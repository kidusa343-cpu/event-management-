import { z } from 'zod';
import { isoDateTimeSchema, uuidSchema } from './common.js';

export const PASSWORD_POLICY = { minLength: 12, maxLength: 128 } as const;

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email must be at most 254 characters')
  .pipe(z.email({ message: 'Must be a valid email address' }));

export const passwordSchema = z
  .string()
  .min(PASSWORD_POLICY.minLength, `Password must be at least ${PASSWORD_POLICY.minLength} characters`)
  .max(PASSWORD_POLICY.maxLength, `Password must be at most ${PASSWORD_POLICY.maxLength} characters`);

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, 'Display name is required')
  .max(100, 'Display name must be at most 100 characters')
  .refine((v) => !CONTROL_CHARS.test(v), 'Display name contains invalid characters');

/** Opaque URL-safe token: 32 random bytes, base64url encoded (43 chars). */
export const opaqueTokenSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/, 'Invalid token');

export const registerRequestSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    displayName: displayNameSchema,
    /** Signing up to list a business: starts at once, so no confirmation mail is sent. */
    forBusiness: z.boolean().optional(),
  })
  .strict();

export const loginRequestSchema = z
  .object({
    email: emailSchema,
    // Only bound the length on login: policy changes must not lock out existing users.
    password: z.string().min(1, 'Password is required').max(PASSWORD_POLICY.maxLength),
  })
  .strict();

export const verifyEmailRequestSchema = z.object({ token: opaqueTokenSchema }).strict();

export const forgotPasswordRequestSchema = z.object({ email: emailSchema }).strict();

export const resetPasswordRequestSchema = z
  .object({ token: opaqueTokenSchema, password: passwordSchema })
  .strict();

export const platformRoleSchema = z.enum(['USER', 'ADMIN']);

export const publicUserSchema = z.object({
  id: uuidSchema,
  email: z.string(),
  displayName: z.string(),
  emailVerified: z.boolean(),
  platformRole: platformRoleSchema,
  createdAt: isoDateTimeSchema,
});

export const loginResponseSchema = z.object({
  user: publicUserSchema,
  csrfToken: z.string(),
});

export const acceptedResponseSchema = z.object({ message: z.string() });
