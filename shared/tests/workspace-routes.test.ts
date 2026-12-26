import { describe, expect, it } from 'vitest';
import {
  PLAN_CATEGORIES,
  ROUTES,
  importGuests,
  isVendorCategory,
  notificationListQuerySchema,
} from '../src/index.js';

type Builder = (...args: string[]) => string;

/** Every route builder in a ROUTES group, by name. */
function builders(group: Record<string, unknown>): [string, Builder][] {
  return Object.entries(group).filter((e): e is [string, Builder] => typeof e[1] === 'function');
}

describe('WS-CT-01 workspace, invitation and notification routes', () => {
  // Ids reach these builders from URLs and server-rendered pages: a hostile value must never
  // escape its own path segment (no traversal, no extra query, no fragment).
  const HOSTILE = '../x/../y?z=1#f';
  const groups = { workspaces: ROUTES.workspaces, invitations: ROUTES.invitations, notifications: ROUTES.notifications };

  it.each(Object.entries(groups).flatMap(([g, group]) => builders(group).map(([name, fn]) => [`${g}.${name}`, fn] as const)))(
    '%s keeps every argument inside one encoded path segment',
    (_name, fn) => {
      const path = fn(HOSTILE, HOSTILE);
      expect(path.startsWith('/')).toBe(true);
      expect(path).not.toMatch(/[?#]/);
      expect(path.split('/')).not.toContain('..');
      expect(path).toContain(encodeURIComponent(HOSTILE));
    },
  );

  it('builds the exact paths the API mounts', () => {
    const w = ROUTES.workspaces;
    expect(w.collection).toBe('/workspaces');
    expect(w.item('w1')).toBe('/workspaces/w1');
    expect(w.overview('w1')).toBe('/workspaces/w1/overview');
    expect(w.planItem('w1', 'i1')).toBe('/workspaces/w1/items/i1');
    expect(w.itemAcceptPrice('w1', 'i1')).toBe('/workspaces/w1/items/i1/accept-price');
    expect(w.importSelections('w1')).toBe('/workspaces/w1/items/import-selections');
    expect(w.guestExport('w1')).toBe('/workspaces/w1/guests/export.csv');
    expect(w.member('w1', 'u1')).toBe('/workspaces/w1/members/u1');
    expect(w.suggestionDecision('w1', 's1')).toBe('/workspaces/w1/suggestions/s1/decision');
    expect(w.file('w1', 'f1')).toBe('/workspaces/w1/files/f1');
    expect(ROUTES.invitations.accept).toBe('/invitations/accept');
    expect(ROUTES.invitations.preview('tok')).toBe('/invitations/tok');
    expect(ROUTES.notifications.read('n1')).toBe('/me/notifications/n1/read');
    expect(ROUTES.notifications.readAll).toBe('/me/notifications/read-all');
  });

  it('every workspace builder produces a distinct path (no two endpoints collide)', () => {
    const paths = builders(ROUTES.workspaces).map(([, fn]) => fn('w1', 'c1'));
    expect(new Set(paths).size).toBe(paths.length);
  });
});

describe('WS-CT-02 small workspace helpers', () => {
  it('only Venues is not a vendor category', () => {
    expect(PLAN_CATEGORIES.filter((c) => !isVendorCategory(c))).toEqual(['VENUES']);
  });

  it('notification list query reads unread=true/false as a boolean and rejects anything else', () => {
    expect(notificationListQuerySchema.parse({ unread: 'true' })).toEqual({ unread: true });
    expect(notificationListQuerySchema.parse({ unread: 'false' })).toEqual({ unread: false });
    expect(notificationListQuerySchema.parse({})).toEqual({});
    expect(notificationListQuerySchema.safeParse({ unread: 'yes' }).success).toBe(false);
  });

  it('guest import reports an over-long name on its line instead of truncating it', () => {
    const result = importGuests(`name,email\n${'a'.repeat(121)},a@example.com\nAbebe,abebe@example.com`);
    expect(result.errors).toEqual([{ line: 2, message: 'The name is too long.' }]);
    expect(result.guests.map((g) => g.name)).toEqual(['Abebe']);
  });
});
