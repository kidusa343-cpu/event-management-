import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false'], { message: 'must be "true" or "false"' })
  .transform((v) => v === 'true');

const int = (min: number, max: number, fallback: number) =>
  z.coerce.number().int().min(min).max(max).default(fallback);

function isBareOrigin(value: string): boolean {
  try {
    return new URL(value).origin === value;
  } catch {
    return false;
  }
}

const originSchema = z.string().refine(isBareOrigin, 'must be a bare origin (scheme://host[:port])');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_HOST: z.string().min(1).default('127.0.0.1'),
  API_PORT: int(1, 65_535, 4000),
  DATABASE_URL: z
    .string({ message: 'is required' })
    .refine((v) => /^postgres(ql)?:\/\//.test(v), 'must be a postgresql:// URL'),
  DATABASE_POOL_MAX: int(1, 100, 10),
  DATABASE_STATEMENT_TIMEOUT_MS: int(100, 600_000, 10_000),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean))
    .pipe(z.array(originSchema).min(1)),
  APP_BASE_URL: z.url().default('http://localhost:3000'),
  TRUST_PROXY: int(0, 10, 0),
  COOKIE_SECURE: booleanString.optional(),
  SESSION_TTL_HOURS: int(1, 720, 168),
  SESSION_IDLE_TIMEOUT_MINUTES: int(5, 43_200, 1440),
  LOGIN_MAX_FAILED_ATTEMPTS: int(3, 20, 5),
  LOGIN_LOCKOUT_MINUTES: int(1, 1440, 15),
  RATE_LIMIT_WINDOW_MS: int(1000, 3_600_000, 60_000),
  RATE_LIMIT_MAX: int(1, 100_000, 300),
  AUTH_RATE_LIMIT_MAX: int(1, 10_000, 20),
  /** Workspace file uploads per IP per rate-limit window. */
  UPLOAD_RATE_LIMIT_MAX: int(1, 10_000, 20),
  REQUEST_BODY_LIMIT: z
    .string()
    .regex(/^\d{1,4}(kb|mb)$/, 'must look like 100kb or 1mb')
    .default('100kb'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export interface AppConfig {
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly isProduction: boolean;
  readonly host: string;
  readonly port: number;
  readonly databaseUrl: string;
  readonly dbPoolMax: number;
  readonly dbStatementTimeoutMs: number;
  readonly corsOrigins: readonly string[];
  readonly appBaseUrl: string;
  readonly trustProxy: number;
  readonly cookieSecure: boolean;
  readonly sessionTtlMs: number;
  readonly sessionIdleTimeoutMs: number;
  readonly loginMaxFailedAttempts: number;
  readonly loginLockoutMs: number;
  readonly rateLimit: { readonly windowMs: number; readonly max: number; readonly authMax: number; readonly uploadMax: number };
  readonly bodyLimit: string;
  readonly logLevel: string;
}

export class EnvValidationError extends Error {
  override readonly name = 'EnvValidationError';
  constructor(readonly problems: readonly string[]) {
    super(`Invalid environment configuration:\n  - ${problems.join('\n  - ')}`);
  }
}

/**
 * Validates process environment and returns a typed, frozen config.
 * Error messages name the variable and the rule, never the (possibly secret) value.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    throw new EnvValidationError(
      parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    );
  }
  const e = parsed.data;
  const isProduction = e.NODE_ENV === 'production';

  if (isProduction) {
    const problems: string[] = [];
    if (e.COOKIE_SECURE === false) problems.push('COOKIE_SECURE: cannot be false in production');
    if (!e.APP_BASE_URL.startsWith('https://')) problems.push('APP_BASE_URL: must use https in production');
    if (e.CORS_ORIGINS.some((o) => !o.startsWith('https://'))) {
      problems.push('CORS_ORIGINS: all origins must use https in production');
    }
    if (problems.length > 0) throw new EnvValidationError(problems);
  }

  return Object.freeze({
    nodeEnv: e.NODE_ENV,
    isProduction,
    host: e.API_HOST,
    port: e.API_PORT,
    databaseUrl: e.DATABASE_URL,
    dbPoolMax: e.DATABASE_POOL_MAX,
    dbStatementTimeoutMs: e.DATABASE_STATEMENT_TIMEOUT_MS,
    corsOrigins: Object.freeze([...e.CORS_ORIGINS]),
    appBaseUrl: e.APP_BASE_URL.replace(/\/$/, ''),
    trustProxy: e.TRUST_PROXY,
    cookieSecure: isProduction ? true : (e.COOKIE_SECURE ?? false),
    sessionTtlMs: e.SESSION_TTL_HOURS * 3_600_000,
    sessionIdleTimeoutMs: e.SESSION_IDLE_TIMEOUT_MINUTES * 60_000,
    loginMaxFailedAttempts: e.LOGIN_MAX_FAILED_ATTEMPTS,
    loginLockoutMs: e.LOGIN_LOCKOUT_MINUTES * 60_000,
    rateLimit: Object.freeze({
      windowMs: e.RATE_LIMIT_WINDOW_MS,
      max: e.RATE_LIMIT_MAX,
      authMax: e.AUTH_RATE_LIMIT_MAX,
      uploadMax: e.UPLOAD_RATE_LIMIT_MAX,
    }),
    bodyLimit: e.REQUEST_BODY_LIMIT,
    logLevel: e.LOG_LEVEL,
  });
}
