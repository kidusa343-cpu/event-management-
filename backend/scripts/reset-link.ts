/**
 * For the operator: `npm run reset-link -- person@example.com` (root). Prints a link with which that person can
 * choose a new password, once, within a day. The platform sends no email, so this is the way back into an account.
 * Whoever has the link has the account: make sure who is asking, and send it to them alone.
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig } from '../src/config/env.js';
import { systemClock } from '../src/lib/clock.js';
import { createLogger } from '../src/lib/logger.js';
import { createPrismaClient } from '../src/lib/prisma.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { LogMailer } from '../src/modules/auth/mailer.js';
import { SessionService } from '../src/modules/auth/session.service.js';

const rootEnv = resolve(import.meta.dirname, '..', '..', '.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

async function main(): Promise<void> {
  const [address, ...more] = process.argv.slice(2);
  if (!address?.includes('@') || more.length > 0) throw new Error('Usage: npm run reset-link -- person@example.com');
  const config = loadConfig();
  const logger = createLogger({ level: 'error' });
  const prisma = createPrismaClient({ ...config, dbPoolMax: 1 });
  try {
    const auth = new AuthService(prisma, new SessionService(prisma, config, systemClock), new LogMailer(logger, false), logger, config, systemClock);
    const link = await auth.createResetLink(address);
    if (!link) throw new Error('There is no active account with that address.');
    process.stdout.write(`Send this link to that person only. It works once, for 24 hours:\n\n  ${link}\n\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
