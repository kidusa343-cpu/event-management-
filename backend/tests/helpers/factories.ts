import type { Express } from 'express';
import request from 'supertest';
import { COOKIES, HEADERS, type OrgRole } from '@event-platform/shared';
import { hashPassword } from '../../src/lib/password.js';
import type { PrismaClient } from '../../src/lib/prisma.js';
import { TEST_ORIGIN } from './test-app.js';

export const DEFAULT_PASSWORD = 'correct horse battery staple';
let defaultHash: Promise<string> | undefined;
let counter = 0;

export interface UserOverrides {
  email?: string;
  password?: string;
  displayName?: string;
  verified?: boolean;
  platformRole?: 'USER' | 'ADMIN';
  status?: 'ACTIVE' | 'SUSPENDED';
}

export async function createUser(prisma: PrismaClient, overrides: UserOverrides = {}) {
  const n = ++counter; // captured before any await so parallel calls get distinct emails
  const password = overrides.password ?? DEFAULT_PASSWORD;
  const passwordHash =
    password === DEFAULT_PASSWORD ? await (defaultHash ??= hashPassword(DEFAULT_PASSWORD)) : await hashPassword(password);
  const user = await prisma.user.create({
    data: {
      email: overrides.email ?? `user${n}-${Date.now()}@example.com`,
      displayName: overrides.displayName ?? `User ${n}`,
      passwordHash,
      emailVerifiedAt: overrides.verified === false ? null : new Date(),
      platformRole: overrides.platformRole ?? 'USER',
      status: overrides.status ?? 'ACTIVE',
    },
  });
  return { ...user, password };
}

export interface LoggedIn {
  agent: ReturnType<typeof request.agent>;
  csrfToken: string;
  sessionToken: string;
  userId: string;
}

/** Logs in through the real endpoint; the returned agent carries the session cookie. */
export async function loginAs(app: Express, email: string, password = DEFAULT_PASSWORD): Promise<LoggedIn> {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').set('Origin', TEST_ORIGIN).send({ email, password });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  const sessionToken = extractCookie(res.headers['set-cookie'], COOKIES.session);
  if (!sessionToken) throw new Error('no session cookie');
  return { agent, csrfToken: res.body.data.csrfToken as string, sessionToken, userId: res.body.data.user.id as string };
}

export function extractCookie(setCookie: string | string[] | undefined, name: string): string | undefined {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  for (const c of list) {
    const [pair] = c.split(';');
    const [key, ...value] = (pair ?? '').split('=');
    if (key === name) return value.join('=');
  }
  return undefined;
}

export function cookieAttributes(setCookie: string | string[] | undefined, name: string): string | undefined {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  return list.find((c) => c.startsWith(`${name}=`));
}

export function withCsrf(session: LoggedIn) {
  return { [HEADERS.csrf]: session.csrfToken, Origin: TEST_ORIGIN };
}

export async function createOrganizationWithMember(
  prisma: PrismaClient,
  userId: string,
  role: OrgRole,
  name = `Org ${++counter}`,
) {
  const org = await prisma.organization.create({
    data: { name, slug: `org-${counter}-${Date.now()}`, kind: 'VENUE_OPERATOR' },
  });
  await prisma.membership.create({ data: { organizationId: org.id, userId, role } });
  return org;
}
