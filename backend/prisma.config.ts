import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'prisma/config';

// Load the root .env for CLI usage (migrate/generate). Existing env vars take precedence.
const rootEnv = resolve(import.meta.dirname, '..', '.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    // `prisma generate` does not need a database; migrate commands fail clearly if unset.
    url: process.env.DATABASE_URL ?? '',
  },
});
