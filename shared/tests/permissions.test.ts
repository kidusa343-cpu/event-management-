import { describe, expect, it } from 'vitest';
import {
  ORG_ROLES,
  PERMISSIONS,
  hasPermission,
  isOrgRole,
  permissionsFor,
  type OrgRole,
  type Permission,
} from '../src/authz/permissions.js';

/** Explicit expected matrix: changing a grant requires changing this test deliberately. */
const EXPECTED: Record<OrgRole, Permission[]> = {
  OWNER: [...PERMISSIONS],
  MANAGER: [
    'org:read',
    'org:update',
    'members:read',
    'venues:read',
    'venues:write',
    'bookings:read',
    'bookings:respond',
    'finance:read',
  ],
  STAFF: ['org:read', 'venues:read', 'bookings:read'],
};

describe('AUTHZ-01 / SEC-AUTHZ-06 permission matrix', () => {
  for (const role of ORG_ROLES) {
    for (const permission of PERMISSIONS) {
      const expected = EXPECTED[role].includes(permission);
      it(`${role} ${expected ? 'has' : 'lacks'} ${permission}`, () => {
        expect(hasPermission(role, permission)).toBe(expected);
      });
    }
  }

  it('permissionsFor returns the role grants in canonical order', () => {
    expect(permissionsFor('STAFF')).toEqual(EXPECTED.STAFF);
    expect(permissionsFor('OWNER')).toEqual([...PERMISSIONS]);
  });

  it('only OWNER may manage members, delete org or manage finance', () => {
    for (const p of ['members:manage', 'org:delete', 'finance:manage'] as const) {
      expect(ORG_ROLES.filter((r) => hasPermission(r, p))).toEqual(['OWNER']);
    }
  });

  it('isOrgRole narrows only known roles', () => {
    expect(isOrgRole('MANAGER')).toBe(true);
    expect(isOrgRole('ADMIN')).toBe(false);
    expect(isOrgRole('owner')).toBe(false);
    expect(isOrgRole(undefined)).toBe(false);
  });
});
