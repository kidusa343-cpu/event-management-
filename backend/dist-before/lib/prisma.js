import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
export function createPrismaClient(config) {
    const adapter = new PrismaPg({
        connectionString: config.databaseUrl,
        max: config.dbPoolMax,
        // Opened when first needed and then kept: one page uses several at once, and opening them again after
        // every quiet moment would make its visitor wait (seconds, when the database's machine is busy).
        min: config.dbPoolMax,
        keepAlive: true,
        connectionTimeoutMillis: 5_000,
        statement_timeout: config.dbStatementTimeoutMs,
    });
    return new PrismaClient({ adapter });
}
export { PrismaClient };
export { Prisma } from '../generated/prisma/client.js';
//# sourceMappingURL=prisma.js.map