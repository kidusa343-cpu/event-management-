import type { PublicUser } from '@event-platform/shared';
import type { AuthUser } from '../../types/request.js';

export function toPublicUser(user: AuthUser): PublicUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    emailVerified: user.emailVerifiedAt !== null,
    platformRole: user.platformRole,
    createdAt: user.createdAt.toISOString(),
  };
}
