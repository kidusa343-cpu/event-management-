import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import type { AppConfig } from '../config/env.js';

export function createPrismaClient(
  config: Pick<AppConfig, 'databaseUrl' | 'dbPoolMax' | 'dbStatementTimeoutMs'>,
): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: config.databaseUrl,
    max: config.dbPoolMax,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    statement_timeout: config.dbStatementTimeoutMs,
  });
  return new PrismaClient({ adapter });
}

export { PrismaClient };
export { Prisma } from '../generated/prisma/client.js';
