import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
// Load root .env for local development; real environment variables take precedence.
const rootEnv = resolve(import.meta.dirname, '..', '..', '.env');
if (existsSync(rootEnv))
    process.loadEnvFile(rootEnv);
const { loadConfig, EnvValidationError } = await import('./config/env.js');
const { createLogger } = await import('./lib/logger.js');
const { createPrismaClient } = await import('./lib/prisma.js');
const { createApp } = await import('./app.js');
const { LogMailer } = await import('./modules/auth/mailer.js');
let config;
try {
    config = loadConfig();
}
catch (error) {
    if (error instanceof EnvValidationError) {
        console.error(error.message);
        process.exit(1);
    }
    throw error;
}
const logger = createLogger({ level: config.logLevel });
const prisma = createPrismaClient(config);
const mailer = new LogMailer(logger, !config.isProduction);
if (config.isProduction)
    logger.warn('LogMailer in use: configure a real email transport before launch');
const app = createApp({ config, prisma, logger, mailer });
const server = createServer(app);
server.requestTimeout = 30_000;
server.headersTimeout = 10_000;
server.keepAliveTimeout = 5_000;
server.listen(config.port, config.host, () => {
    logger.info({ host: config.host, port: config.port, env: config.nodeEnv }, 'API listening');
});
let shuttingDown = false;
async function shutdown(signal) {
    if (shuttingDown)
        return;
    shuttingDown = true;
    logger.info({ signal }, 'shutting down');
    const force = setTimeout(() => {
        logger.error('forced shutdown after timeout');
        process.exit(1);
    }, 10_000);
    force.unref();
    server.close(async () => {
        await prisma.$disconnect();
        logger.info('shutdown complete');
        process.exit(0);
    });
    server.closeIdleConnections();
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
    logger.fatal({ err: reason }, 'unhandled promise rejection');
    void shutdown('unhandledRejection');
});
//# sourceMappingURL=server.js.map