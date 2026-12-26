/**
 * Organization role → permission matrix.
 * The backend is the only enforcement point; the frontend may use this solely to hide UI.
 */
export const PLATFORM_ROLES = ['USER', 'ADMIN'] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export const ORG_ROLES = ['OWNER', 'MANAGER', 'STAFF'] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export const PERMISSIONS = [
  'org:read',
  'org:update',
  'org:delete',
  'members:read',
  'members:manage',
  'venues:read',
  'venues:write',
  'bookings:read',
  'bookings:respond',
  'finance:read',
  'finance:manage',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ROLE_PERMISSIONS: Readonly<Record<OrgRole, ReadonlySet<Permission>>> = {
  OWNER: new Set<Permission>(PERMISSIONS),
  MANAGER: new Set<Permission>([
    'org:read',
    'org:update',
    'members:read',
    'venues:read',
    'venues:write',
    'bookings:read',
    'bookings:respond',
    'finance:read',
  ]),
  STAFF: new Set<Permission>(['org:read', 'venues:read', 'bookings:read']),
};

export function isOrgRole(value: unknown): value is OrgRole {
  return typeof value === 'string' && (ORG_ROLES as readonly string[]).includes(value);
}

export function hasPermission(role: OrgRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}

export function permissionsFor(role: OrgRole): Permission[] {
  return PERMISSIONS.filter((p) => ROLE_PERMISSIONS[role].has(p));
}
