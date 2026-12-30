import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Load root .env for local development; real environment variables take precedence.
const rootEnv = resolve(import.meta.dirname, '..', '..', '.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const { loadConfig, EnvValidationError } = await import('./config/env.js');
const { createLogger } = await import('./lib/logger.js');
const { createPrismaClient } = await import('./lib/prisma.js');
const { createApp } = await import('./app.js');
const { createHttpServer } = await import('./http-server.js');
const { LogMailer } = await import('./modules/auth/mailer.js');

let config;
try {
  config = loadConfig();
} catch (error) {
  if (error instanceof EnvValidationError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}

const logger = createLogger({ level: config.logLevel });
const prisma = createPrismaClient(config);
const mailer = new LogMailer(logger, !config.isProduction);
if (config.emailDelivery === 'off') logger.info('Email is off: addresses are not confirmed, and forgotten passwords need a link made by hand (deployment.md)');

const app = createApp({ config, prisma, logger, mailer });
const server = createHttpServer(app);

server.listen(config.port, config.host, () => {
  logger.info({ host: config.host, port: config.port, env: config.nodeEnv }, 'API listening');
});

let shuttingDown = false;
/** Ends the API in good order. The exit code tells whatever runs it whether to start it again. */
async function shutdown(signal: string, exitCode = 0): Promise<void> {
  if (shuttingDown) return;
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
    process.exit(exitCode);
  });
  server.closeIdleConnections();
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'unhandled promise rejection');
  void shutdown('unhandledRejection', 1);
});
