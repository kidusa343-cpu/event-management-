import { pino } from 'pino';
export const REDACT_PATHS = [
    'req.headers.authorization',
    'req.headers.cookie',
    'req.headers["x-csrf-token"]',
    'res.headers["set-cookie"]',
    'password',
    'newPassword',
    'token',
    'csrfToken',
    'passwordHash',
    '*.password',
    '*.newPassword',
    '*.token',
    '*.csrfToken',
    '*.passwordHash',
];
export function createLogger(options, destination) {
    return pino({
        level: options.level,
        base: { service: 'event-platform-api' },
        redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
        timestamp: pino.stdTimeFunctions.isoTime,
    }, destination);
}
//# sourceMappingURL=logger.js.map