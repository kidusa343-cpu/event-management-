/**
 * Development seed: `npm run db:seed` (root). Reads SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD from
 * the root .env (and, optionally, SEED_VENDOR_EMAIL / SEED_VENDOR_PASSWORD for the vendor test account),
 * hashes the passwords with argon2id, and upserts demo data. Refuses production.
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
        ...(result.vendorAccount
          ? [
              `  Vendor test account (DEV ONLY): ${result.vendorAccount.email} — ${result.vendorAccount.created ? 'created' : result.vendorAccount.passwordUpdated ? 'password updated' : 'unchanged'}; its business was ${result.vendorAccount.businessCreated ? 'created with sample listings and bookings' : 'left as it is'}`,
              '  Password: value of SEED_VENDOR_PASSWORD (never printed)',
            ]
          : ['  Vendor test account: skipped (set SEED_VENDOR_EMAIL and SEED_VENDOR_PASSWORD in .env to create it)']),
        `  Demo venues upserted: ${result.venues} (flagged isDemo: simulated pricing and availability)`,
        `  Demo vendors upserted: ${result.vendors} (flagged isDemo: fictional businesses, illustrative ETB prices)`,
        ...(result.kept.length ? [`  Left as they are, because their owner changed or deleted them: ${result.kept.join(', ')}`] : []),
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
