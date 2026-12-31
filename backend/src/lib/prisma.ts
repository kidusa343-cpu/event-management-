import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import type { AppConfig } from '../config/env.js';

/** A hosted database that nobody used for a while sleeps, and needs seconds before it takes a connection. */
const CONNECT_WITHIN_MS = 15_000;

export function createPrismaClient(
  config: Pick<AppConfig, 'databaseUrl' | 'dbPoolMax' | 'dbStatementTimeoutMs'>,
): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: config.databaseUrl,
    max: config.dbPoolMax,
    // Opened when first needed and then kept: one page uses several at once, and opening them again after
    // every quiet moment would make its visitor wait (seconds, when the database's machine is busy).
    min: config.dbPoolMax,
    keepAlive: true,
    connectionTimeoutMillis: CONNECT_WITHIN_MS,
    statement_timeout: config.dbStatementTimeoutMs,
  });
  // A transaction waits for its connection as long as anything else does (Prisma's own limit is 2 seconds), and has
  // time for its steps when each one travels to a database far away.
  return new PrismaClient({ adapter, transactionOptions: { maxWait: CONNECT_WITHIN_MS, timeout: 15_000 } });
}

export { PrismaClient };
export { Prisma } from '../generated/prisma/client.js';
