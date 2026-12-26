import { describe, expect, it } from 'vitest';
import {
  LOCATION_KINDS,
  LOCATION_KIND_LABELS,
  PLAN_CATEGORIES,
  PLAN_CATEGORY_LABELS,
  TASK_SUGGESTIONS,
  WORKSPACE_ACTIONS,
  WORKSPACE_EVENT_TYPES,
  WORKSPACE_ROLES,
  canGrantRole,
  canInWorkspace,
  csvCell,
  importGuests,
  parseCsv,
  planningProgress,
  summarizeBudget,
  toCsv,
  workspaceActionsFor,
  createWorkspaceSchema,
  updateWorkspaceSchema,
  addPlanItemSchema,
  createSuggestionSchema,
  decideSuggestionSchema,
  createScheduleEntrySchema,
  createTaskSchema,
  createIdeaSchema,
  createGuestSchema,
  createInvitationSchema,
  type BudgetItem,
  type PriceLine,
} from '../src/index.js';

describe('WS-CAT workspace catalogue', () => {
  it('WS-CAT-01 offers the eight agreed event types', () => {
    expect(WORKSPACE_EVENT_TYPES).toEqual(['WEDDING', 'BIRTHDAY', 'TRIP', 'CORPORATE', 'FESTIVAL', 'FAMILY', 'PRIVATE_PARTY', 'CUSTOM']);
  });

  it('WS-CAT-02 location choices are home, office, venue, other and undecided — no destination', () => {
    expect(LOCATION_KINDS).toEqual(['HOME', 'OFFICE', 'VENUE', 'OTHER', 'UNDECIDED']);
    expect(Object.values(LOCATION_KIND_LABELS).join(' ').toLowerCase()).not.toContain('destination');
    expect(LOCATION_KIND_LABELS.UNDECIDED).toBe('Not decided yet');
  });

  it('WS-CAT-03 plan categories are places plus the nine vendor categories, all labelled', () => {
    expect(PLAN_CATEGORIES).toHaveLength(10);
    expect(PLAN_CATEGORIES[0]).toBe('VENUES');
    expect(PLAN_CATEGORY_LABELS.VENUES).toBe('Venues');
    for (const c of PLAN_CATEGORIES) expect(PLAN_CATEGORY_LABELS[c]).toBeTruthy();
  });

  it('WS-CAT-04 suggested tasks exist for every event type with unique keys', () => {
    for (const type of WORKSPACE_EVENT_TYPES) {
      const keys = TASK_SUGGESTIONS[type].map((t) => t.key);
      expect(keys.length).toBeGreaterThan(0);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
});

describe('WS-ROLE role permissions (owner decides)', () => {
  it('WS-ROLE-01 the owner can do everything', () => {
    for (const a of WORKSPACE_ACTIONS) expect(canInWorkspace('OWNER', a)).toBe(true);
  });

  it('WS-ROLE-02 only the owner decides suggestions, changes the official plan, schedule, workspace and roles', () => {
    for (const role of ['ADMIN', 'EDITOR', 'VIEWER'] as const) {
      for (const a of ['suggestions:decide', 'plan:decide', 'schedule:edit', 'workspace:manage', 'members:manage', 'prices:accept'] as const) {
        expect(canInWorkspace(role, a), `${role} ${a}`).toBe(false);
      }
    }
  });

  it('WS-ROLE-03 admins help manage: save alternatives, tasks, guests, invites, records', () => {
    for (const a of ['plan:save', 'tasks:manage', 'guests:manage', 'members:invite', 'records:manage', 'suggestions:create'] as const) {
      expect(canInWorkspace('ADMIN', a)).toBe(true);
    }
  });

  it('WS-ROLE-04 editors contribute ideas, suggestions, comments and their assigned tasks only', () => {
    expect(workspaceActionsFor('EDITOR').sort()).toEqual(
      ['workspace:view', 'tasks:work-assigned', 'ideas:create', 'suggestions:create', 'comments:create', 'files:upload'].sort(),
    );
  });

  it('WS-ROLE-05 viewers only view', () => {
    expect(workspaceActionsFor('VIEWER')).toEqual(['workspace:view']);
  });

  it('WS-ROLE-06 owners grant any invitable role; admins only editor/viewer; others none', () => {
    expect(canGrantRole('OWNER', 'ADMIN')).toBe(true);
    expect(canGrantRole('ADMIN', 'ADMIN')).toBe(false);
    expect(canGrantRole('ADMIN', 'EDITOR')).toBe(true);
    expect(canGrantRole('ADMIN', 'VIEWER')).toBe(true);
    expect(canGrantRole('EDITOR', 'VIEWER')).toBe(false);
    expect(canGrantRole('VIEWER', 'VIEWER')).toBe(false);
    expect(WORKSPACE_ROLES).toEqual(['OWNER', 'ADMIN', 'EDITOR', 'VIEWER']);
  });
});

const line = (kind: PriceLine['kind'], amountMinor: number): PriceLine => ({ kind, label: kind, detail: null, amountMinor });
const item = (over: Partial<BudgetItem> & { price: BudgetItem['price'] }): BudgetItem => ({ status: 'SELECTED', listingState: 'AVAILABLE', ...over });

describe('WS-BUD authoritative budget summary', () => {
  it('WS-BUD-01 separates listed prices from extras, custom amounts and booked prices', () => {
    const s = summarizeBudget(
      [
        item({ price: { status: 'LISTED', currency: 'ETB', lines: [line('BASE', 100_000), line('EXTRA', 20_000)], totalMinor: 120_000 } }),
        item({ price: { status: 'CUSTOM', currency: 'ETB', lines: [line('CUSTOM', 5_000)], totalMinor: 5_000 } }),
        item({ price: { status: 'BOOKED', currency: 'ETB', lines: [line('BOOKED', 300_000)], totalMinor: 300_000 } }),
      ],
      null,
    );
    expect(s.selected).toEqual([{ currency: 'ETB', listedMinor: 100_000, extrasMinor: 20_000, customMinor: 5_000, bookedMinor: 300_000, totalMinor: 425_000 }]);
  });

  it('WS-BUD-02 awaiting prices are counted, never added as a number', () => {
    const s = summarizeBudget(
      [
        item({ price: { status: 'AWAITING', currency: null, lines: [], totalMinor: null } }),
        item({ price: { status: 'LISTED', currency: 'ETB', lines: [line('BASE', 1_000)], totalMinor: 1_000 } }),
      ],
      null,
    );
    expect(s.awaitingCount).toBe(1);
    expect(s.selected[0]!.totalMinor).toBe(1_000);
  });

  it('WS-BUD-03 saved alternatives are summed apart from the selected total', () => {
    const s = summarizeBudget(
      [
        item({ status: 'SAVED', price: { status: 'LISTED', currency: 'ETB', lines: [line('BASE', 9_999)], totalMinor: 9_999 } }),
        item({ price: { status: 'LISTED', currency: 'ETB', lines: [line('BASE', 1_000)], totalMinor: 1_000 } }),
      ],
      null,
    );
    expect(s.selected[0]!.totalMinor).toBe(1_000);
    expect(s.saved).toEqual({ count: 1, totals: [{ currency: 'ETB', totalMinor: 9_999 }] });
  });

  it('WS-BUD-04 different currencies are never added together or converted', () => {
    const s = summarizeBudget(
      [
        item({ price: { status: 'LISTED', currency: 'USD', lines: [line('BASE', 500)], totalMinor: 500 } }),
        item({ price: { status: 'LISTED', currency: 'ETB', lines: [line('BASE', 700)], totalMinor: 700 } }),
      ],
      { currency: 'ETB', amountMinor: 1_000 },
    );
    expect(s.selected.map((t) => [t.currency, t.totalMinor])).toEqual([
      ['ETB', 700],
      ['USD', 500],
    ]);
    expect(s.budget).toEqual({ currency: 'ETB', amountMinor: 1_000, remainingMinor: 300, over: false });
  });

  it('WS-BUD-05 flags going over budget and counts unavailable chosen listings', () => {
    const s = summarizeBudget(
      [item({ listingState: 'UNAVAILABLE', price: { status: 'LISTED', currency: 'ETB', lines: [line('BASE', 2_000)], totalMinor: 2_000 } })],
      { currency: 'ETB', amountMinor: 1_500 },
    );
    expect(s.budget).toMatchObject({ remainingMinor: -500, over: true });
    expect(s.unavailableCount).toBe(1);
  });
});

describe('WS-PROG planning progress', () => {
  it('WS-PROG-01 counts six milestones and treats an empty task list as not done', () => {
    const p = planningProgress({ hasDate: true, placeSettled: false, selectedServices: 2, hasBudget: false, guests: 0, tasksOpen: 0, tasksDone: 0 });
    expect(p).toMatchObject({ done: 2, total: 6 });
    expect(planningProgress({ hasDate: false, placeSettled: false, selectedServices: 0, hasBudget: false, guests: 0, tasksOpen: 0, tasksDone: 3 }).done).toBe(1);
  });
});

describe('WS-GST guest import and export', () => {
  it('WS-GST-01 parses quoted CSV with commas, doubled quotes and CRLF', () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\nd,e,f\r\n')).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['d', 'e', 'f'],
    ]);
  });

  it('WS-GST-02 imports by header names and reports invalid rows with line numbers', () => {
    const r = importGuests('Name,Email,Group,Plus ones,Dietary\nAbebe,ABEBE@example.com,Family,2,Vegetarian\n,x@y.z,,,\nSara,not-an-email,,,\nHanna,,,-1,\n');
    expect(r.guests).toEqual([{ name: 'Abebe', email: 'abebe@example.com', phone: null, group: 'Family', plusOnes: 2, dietary: 'Vegetarian', notes: null }]);
    expect(r.errors.map((e) => e.line)).toEqual([3, 4, 5]);
  });

  it('WS-GST-03 without a header, columns are name, email, phone, group', () => {
    expect(importGuests('Liya,liya@example.com,+251911000000,Friends').guests[0]).toMatchObject({ name: 'Liya', phone: '+251911000000', group: 'Friends' });
  });

  it('WS-GST-04 export neutralises spreadsheet formulas (CSV injection)', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('@SUM')).toBe("'@SUM");
    expect(csvCell(-3)).toBe("'-3");
    expect(toCsv(['Name'], [['A, B']])).toBe('Name\r\n"A, B"\r\n');
  });

  it('WS-GST-05 empty or oversized imports are refused', () => {
    expect(importGuests('').errors[0]!.message).toMatch(/empty/);
    expect(importGuests('Name\n' + 'x\n'.repeat(2001)).guests).toHaveLength(0);
  });
});

describe('WS-SCH request schemas', () => {
  it('WS-SCH-01 a workspace needs only a name and an event type', () => {
    expect(createWorkspaceSchema.parse({ name: 'Our wedding', eventType: 'WEDDING' })).toMatchObject({ name: 'Our wedding', locationKind: 'UNDECIDED' });
    expect(createWorkspaceSchema.safeParse({ eventType: 'WEDDING' }).success).toBe(false);
    expect(createWorkspaceSchema.safeParse({ name: 'x', eventType: 'DESTINATION' }).success).toBe(false);
    expect(createWorkspaceSchema.safeParse({ name: 'x', eventType: 'TRIP', locationKind: 'DESTINATION' }).success).toBe(false);
  });

  it('WS-SCH-02 other place does not require naming the location; optional details are validated', () => {
    expect(createWorkspaceSchema.safeParse({ name: 'x', eventType: 'FAMILY', locationKind: 'OTHER' }).success).toBe(true);
    expect(createWorkspaceSchema.safeParse({ name: 'x', eventType: 'FAMILY', startDate: '2027-02-30' }).success).toBe(false);
    expect(createWorkspaceSchema.safeParse({ name: 'x', eventType: 'FAMILY', startDate: '2027-03-02', endDate: '2027-03-01' }).success).toBe(false);
    expect(createWorkspaceSchema.safeParse({ name: 'x', eventType: 'FAMILY', guestEstimate: -1 }).success).toBe(false);
    expect(createWorkspaceSchema.safeParse({ name: 'x', eventType: 'FAMILY', budgetMinor: 100, currency: 'etb' }).success).toBe(false);
    expect(createWorkspaceSchema.safeParse({ name: 'x', eventType: 'FAMILY', extra: 1 }).success).toBe(false);
  });

  it('WS-SCH-03 updates are partial, carry a version, and can clear optional fields', () => {
    expect(updateWorkspaceSchema.parse({ version: 1, startDate: null })).toEqual({ version: 1, startDate: null });
    expect(updateWorkspaceSchema.safeParse({ name: 'x' }).success).toBe(false);
  });

  it('WS-SCH-04 plan items reference a listing or are custom; prices never come from the client', () => {
    expect(addPlanItemSchema.safeParse({ source: 'VENDOR_OPTION', vendorSlug: 'meridian-chauffeurs', optionSlug: 'rolls-royce-ghost', packageId: crypto.randomUUID(), status: 'SAVED' }).success).toBe(true);
    expect(addPlanItemSchema.safeParse({ source: 'VENUE', venueId: crypto.randomUUID() }).success).toBe(true);
    expect(addPlanItemSchema.safeParse({ source: 'CUSTOM', category: 'FOOD_CATERING', title: 'Aunt’s injera' }).success).toBe(true);
    const tampered = addPlanItemSchema.safeParse({ source: 'VENUE', venueId: crypto.randomUUID(), totalMinor: 1 });
    expect(tampered.success).toBe(false);
    expect(addPlanItemSchema.safeParse({ source: 'CUSTOM', title: 'no category' }).success).toBe(false);
  });

  it('WS-SCH-05 suggestions: kinds validated; decisions are approve, decline or request changes', () => {
    expect(createSuggestionSchema.safeParse({ kind: 'TRANSPORT', title: 'Use the Ghost', reason: 'Elegant' }).success).toBe(true);
    expect(createSuggestionSchema.safeParse({ kind: 'BOOKING', title: 'x' }).success).toBe(false);
    expect(decideSuggestionSchema.safeParse({ decision: 'APPROVE', version: 1 }).success).toBe(true);
    expect(decideSuggestionSchema.safeParse({ decision: 'WITHDRAW', version: 1 }).success).toBe(false);
  });

  it('WS-SCH-06 schedule, tasks, ideas, guests and invitations validate their inputs', () => {
    expect(createScheduleEntrySchema.safeParse({ title: 'Ceremony', kind: 'ACTIVITY', startsAt: '2027-03-01T10:00:00.000Z', endsAt: '2027-03-01T09:00:00.000Z' }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: 'Call caterer', priority: 'HIGH' }).success).toBe(true);
    expect(createIdeaSchema.safeParse({ kind: 'MARKETPLACE_PHOTO', imageUrl: 'https://evil.example/x.jpg' }).success).toBe(false);
    expect(createIdeaSchema.safeParse({ kind: 'MARKETPLACE_PHOTO', imageUrl: '/vendors/a/hero.jpg' }).success).toBe(true);
    expect(createIdeaSchema.safeParse({ kind: 'MARKETPLACE_PHOTO', imageUrl: '/vendors/../../etc' }).success).toBe(false);
    expect(createIdeaSchema.safeParse({ kind: 'LINK', linkUrl: 'javascript:alert(1)' }).success).toBe(false);
    expect(createGuestSchema.safeParse({ name: 'Abebe', plusOnes: 21 }).success).toBe(false);
    expect(createInvitationSchema.safeParse({ channel: 'PHONE', phone: '+251 911 000 000', role: 'EDITOR' }).success).toBe(true);
    expect(createInvitationSchema.safeParse({ channel: 'PHONE', phone: 'call me', role: 'EDITOR' }).success).toBe(false);
    expect(createInvitationSchema.safeParse({ channel: 'ACCOUNT', email: 'a@b.co', role: 'OWNER' }).success).toBe(false);
  });
});
