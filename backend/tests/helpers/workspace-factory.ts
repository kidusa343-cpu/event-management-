import type { Express } from 'express';
import type { PrismaClient } from '../../src/lib/prisma.js';
import { createUser, loginAs, withCsrf, type LoggedIn } from './factories.js';

export const WS = '/api/v1/workspaces';

/** Creates a workspace through the API as `s` and returns its DTO. */
export async function createWorkspace(s: LoggedIn, body: Record<string, unknown> = {}) {
  const res = await s.agent
    .post(WS)
    .set(withCsrf(s))
    .send({ name: 'Our wedding', eventType: 'WEDDING', ...body });
  if (res.status !== 201) throw new Error(`create workspace failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data as { id: string; version: number; [k: string]: unknown };
}

/** Adds a member directly in the database (invitation flows are tested separately) and logs them in. */
export async function addMember(app: Express, prisma: PrismaClient, workspaceId: string, role: 'ADMIN' | 'EDITOR' | 'VIEWER', displayName?: string) {
  const user = await createUser(prisma, displayName ? { displayName } : {});
  await prisma.workspaceMember.create({ data: { workspaceId, userId: user.id, role } });
  return { user, s: await loginAs(app, user.email) };
}

/** Owner + one member of each other role, for authorization matrices. */
export async function workspaceWithTeam(app: Express, prisma: PrismaClient, body: Record<string, unknown> = {}) {
  const ownerUser = await createUser(prisma, { displayName: 'Olivia Owner' });
  const owner = await loginAs(app, ownerUser.email);
  const ws = await createWorkspace(owner, body);
  const admin = await addMember(app, prisma, ws.id, 'ADMIN', 'Adam Admin');
  const editor = await addMember(app, prisma, ws.id, 'EDITOR', 'Edna Editor');
  const viewer = await addMember(app, prisma, ws.id, 'VIEWER', 'Victor Viewer');
  const outsiderUser = await createUser(prisma, { displayName: 'Oscar Outsider' });
  const outsider = await loginAs(app, outsiderUser.email);
  return { ws, owner, ownerUser, admin, editor, viewer, outsider, outsiderUser };
}
