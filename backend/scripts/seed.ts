/**
 * Development seed: `npm run db:seed` (root). Reads SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD from
 * the root .env, hashes the password with argon2id, and upserts demo data. Refuses production.
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createPrismaClient } from '../src/lib/prisma.js';
import { readSeedConfig, SeedConfigError } from '../src/seed/seed-config.js';
import { runSeed } from '../src/seed/run-seed.js';

const rootEnv = resolve(import.meta.dirname, '..', '..', '.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

async function main(): Promise<void> {
  const config = readSeedConfig(process.env);
  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) throw new SeedConfigError('DATABASE_URL must be set');
  const prisma = createPrismaClient({ databaseUrl, dbPoolMax: 2, dbStatementTimeoutMs: 30_000 });
  try {
    const result = await runSeed(prisma, config);
    process.stdout.write(
      [
        'Seed complete (development data).',
        `  Test account (DEV ONLY): ${result.adminEmail} — ${result.adminCreated ? 'created' : result.passwordUpdated ? 'password updated from .env' : 'unchanged'}`,
        '  Password: value of SEED_ADMIN_PASSWORD in .env (never printed)',
        `  Demo venues upserted: ${result.venues} (flagged isDemo: simulated pricing and availability)`,
        `  Demo vendors upserted: ${result.vendors} (flagged isDemo: fictional businesses, illustrative ETB prices)`,
        '',
      ].join('\n'),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`Seed failed: ${error instanceof SeedConfigError ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
