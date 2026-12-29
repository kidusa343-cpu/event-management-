import { emailSchema, passwordSchema } from '@event-platform/shared';
export class SeedConfigError extends Error {
    name = 'SeedConfigError';
}
/**
 * Reads the development test-account credentials from the environment (root `.env`).
 * Credentials are never hard-coded; the seed refuses to run in production.
 */
export function readSeedConfig(env) {
    if (env['NODE_ENV'] === 'production') {
        throw new SeedConfigError('Refusing to seed: NODE_ENV=production. The test account is development-only.');
    }
    const admin = credentials(env, 'SEED_ADMIN');
    if (!env['SEED_VENDOR_EMAIL'] && !env['SEED_VENDOR_PASSWORD'])
        return { adminEmail: admin.email, adminPassword: admin.password };
    const vendor = credentials(env, 'SEED_VENDOR');
    if (vendor.email === admin.email)
        throw new SeedConfigError('SEED_VENDOR_EMAIL must differ from SEED_ADMIN_EMAIL: the vendor test account is not an administrator');
    return { adminEmail: admin.email, adminPassword: admin.password, vendor };
}
function credentials(env, prefix) {
    const email = emailSchema.safeParse(env[`${prefix}_EMAIL`] ?? '');
    if (!email.success)
        throw new SeedConfigError(`${prefix}_EMAIL must be set to a valid email address in .env`);
    const password = env[`${prefix}_PASSWORD`] ?? '';
    if (!passwordSchema.safeParse(password).success) {
        throw new SeedConfigError(`${prefix}_PASSWORD must be set in .env and satisfy the password policy (12–128 characters)`);
    }
    if (/change[-_ ]?me|password|example/i.test(password)) {
        throw new SeedConfigError(`${prefix}_PASSWORD still looks like a placeholder; choose a unique value in .env`);
    }
    return { email: email.data, password };
}
//# sourceMappingURL=seed-config.js.map