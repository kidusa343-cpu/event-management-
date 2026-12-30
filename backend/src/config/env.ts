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
  /** Requests per window for one visitor: the account when signed in, else the address. */
  RATE_LIMIT_MAX: int(1, 100_000, 300),
  /** Requests per window from one address, whoever is behind it. Ten times RATE_LIMIT_MAX unless set. */
  ADDRESS_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(1_000_000).optional(),
  AUTH_RATE_LIMIT_MAX: int(1, 10_000, 20),
  /** File and photo uploads per person per rate-limit window. */
  UPLOAD_RATE_LIMIT_MAX: int(1, 10_000, 20),
  /** Shared with the web server, which uses it to say which visitor a request is for. Required in production. */
  WEB_API_KEY: z
    .string()
    .refine((v) => v === '' || (v.length >= 32 && v.length <= 256), 'must be 32–256 characters')
    .default(''),
  /**
   * off: the platform sends no email, so nothing waits for one: customers book without confirming their address and
   * the operator makes reset links by hand (scripts/reset-link.ts). log: for working on email; mails go to the log.
   */
  EMAIL_DELIVERY: z.enum(['off', 'log']).default('off'),
  /**
   * mock: made-up flights, labelled as samples, for development and testing. off: the platform says that flights
   * are not available yet. Connecting Ethiopian Airlines adds a value here (ethiopian-airlines.md).
   */
  FLIGHT_PROVIDER: z.enum(['off', 'mock']).optional(),
  /** The partner discount on the fare, before taxes. 10 with sample flights unless set. */
  FLIGHT_DISCOUNT_PERCENT: z
    .string()
    .regex(/^(\d|[1-4]\d|50)?$/, 'must be a whole number from 0 to 50')
    .transform((v) => (v === '' ? undefined : Number(v)))
    .optional(),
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
  readonly rateLimit: { readonly windowMs: number; readonly max: number; readonly addressMax: number; readonly authMax: number; readonly uploadMax: number };
  /** null: no web server is trusted to name its visitors. */
  readonly webApiKey: string | null;
  readonly emailDelivery: 'off' | 'log';
  readonly flights: { readonly provider: 'off' | 'mock'; readonly discountPercent: number };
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
    if (e.WEB_API_KEY === '') {
      problems.push('WEB_API_KEY: is required in production (without it all visitors share the web server’s rate limit)');
    }
    if (e.EMAIL_DELIVERY === 'log') {
      problems.push('EMAIL_DELIVERY: must be off in production (mails written to a log reach nobody, and customers would wait for them)');
    }
    if (e.FLIGHT_PROVIDER === 'mock') {
      problems.push('FLIGHT_PROVIDER: cannot be mock in production (customers would be offered flights that do not exist)');
    }
    if (problems.length > 0) throw new EnvValidationError(problems);
  }

  const flightProvider = e.FLIGHT_PROVIDER ?? (isProduction ? 'off' : 'mock');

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
      addressMax: e.ADDRESS_RATE_LIMIT_MAX ?? e.RATE_LIMIT_MAX * 10,
      authMax: e.AUTH_RATE_LIMIT_MAX,
      uploadMax: e.UPLOAD_RATE_LIMIT_MAX,
    }),
    webApiKey: e.WEB_API_KEY || null,
    emailDelivery: e.EMAIL_DELIVERY,
    flights: Object.freeze({ provider: flightProvider, discountPercent: flightProvider === 'off' ? 0 : (e.FLIGHT_DISCOUNT_PERCENT ?? 10) }),
    bodyLimit: e.REQUEST_BODY_LIMIT,
    logLevel: e.LOG_LEVEL,
  });
}
