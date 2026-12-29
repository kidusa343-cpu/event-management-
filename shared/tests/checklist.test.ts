import { describe, expect, it } from 'vitest';
import {
  PLAN_CATEGORIES,
  RECOMMENDATIONS,
  WORKSPACE_EVENT_TYPES,
  WORKSPACE_EVENT_TYPE_LABELS,
  checklistSummary,
  completedBy,
  isKnownFacetTag,
  isVendorCategory,
  recommendationFor,
  recommendedFor,
  withCompletion,
  type ChecklistFacts,
  type ChosenService,
} from '../src/index.js';

const chosen = (over: Partial<ChosenService>): ChosenService => ({
  id: 'i1', category: 'VENUES', title: 'Azure Cove Resort', subtitle: null, name: 'Azure Cove Resort', tags: [], own: false, booked: false, available: true, ...over,
});
const facts = (items: ChosenService[] = [], over: Partial<ChecklistFacts> = {}): ChecklistFacts => ({ items, guests: 0, hasBudget: false, planned: 0, ...over });
const kind = (key: string, f: ChecklistFacts, ignored: string[] = []) => completedBy(key, f, ignored)?.kind ?? null;

describe('CHK-REC what is recommended', () => {
  it('CHK-REC-01 graduations and engagements are event types of their own', () => {
    expect(WORKSPACE_EVENT_TYPE_LABELS.GRADUATION).toBe('Graduation');
    expect(WORKSPACE_EVENT_TYPE_LABELS.ENGAGEMENT).toBe('Engagement');
  });

  it('CHK-REC-02 every event type has its own short list, each thing once, with a sentence and a way to arrange it', () => {
    for (const type of WORKSPACE_EVENT_TYPES) {
      const list = RECOMMENDATIONS[type];
      const keys = list.map((r) => r.key);
      expect(new Set(keys).size, type).toBe(keys.length);
      expect(list.length, type).toBeGreaterThanOrEqual(5);
      expect(list.length, type).toBeLessThanOrEqual(12);
      for (const r of list) {
        expect(r.title.length).toBeGreaterThan(2);
        expect(r.hint.length).toBeGreaterThan(5);
        expect(recommendationFor(r.key)).toEqual(r);
        if (r.category) expect(PLAN_CATEGORIES).toContain(r.category);
        if (r.category || r.section) expect(r.cta, r.key).toBeTruthy();
        if (r.tag) expect(isKnownFacetTag(r.tag, r.category && isVendorCategory(r.category) ? r.category : undefined), r.tag).toBe(true);
      }
    }
    expect(recommendationFor('something-else')).toBeUndefined();
  });

  it('CHK-REC-03 a wedding, a graduation and an engagement start with what they commonly need', () => {
    const titles = (t: (typeof WORKSPACE_EVENT_TYPES)[number]) => RECOMMENDATIONS[t].map((r) => r.title);
    expect(titles('WEDDING')).toEqual([
      'Venue', 'Food & drinks', 'Cake', 'Decoration & flowers', 'Photography & video', 'Make-up & hair', 'Transportation', 'Music & entertainment', 'Invitations', 'Guest list', 'Budget',
    ]);
    for (const t of ['GRADUATION', 'ENGAGEMENT'] as const) expect(titles(t)).toEqual(expect.arrayContaining(['Venue', 'Food & drinks', 'Decoration & flowers', 'Make-up & hair', 'Photography & video']));
    expect(titles('CORPORATE')).not.toContain('Make-up & hair');
  });

  it('CHK-REC-04 a venue is not recommended when the place is already known', () => {
    const has = (kindOfPlace: Parameters<typeof recommendedFor>[1]) => recommendedFor('BIRTHDAY', kindOfPlace).some((r) => r.key === 'venue');
    expect([has('UNDECIDED'), has('VENUE')]).toEqual([true, true]);
    expect([has('HOME'), has('OFFICE'), has('OTHER')]).toEqual([false, false, false]);
  });
});

describe('CHK-AUTO what ticks an item off', () => {
  it('CHK-AUTO-01 a booking or a choice of the right kind, and nothing else', () => {
    expect(kind('venue', facts())).toBeNull();
    expect(kind('venue', facts([chosen({})]))).toBe('CHOSEN');
    expect(kind('venue', facts([chosen({ booked: true })]))).toBe('BOOKED');
    expect(kind('photography', facts([chosen({ booked: true })]))).toBeNull();
    expect(kind('photography', facts([chosen({ category: 'PHOTOGRAPHY_MEDIA' })]))).toBe('CHOSEN');
    expect(kind('agenda', facts([chosen({})], { guests: 5, hasBudget: true }))).toBeNull();
    expect(kind('no-such-key', facts([chosen({})]))).toBeNull();
  });

  it('CHK-AUTO-02 names what was arranged: what is booked, else what was arranged elsewhere, else what is only chosen', () => {
    const items = [chosen({ id: 'a', name: 'Rosewood' }), chosen({ id: 'b', name: 'Azure Cove', booked: true }), chosen({ id: 'c', name: 'Rosewood' }), chosen({ id: 'd', name: 'Our garden', own: true })];
    expect(completedBy('venue', facts(items))).toEqual({ kind: 'BOOKED', names: ['Azure Cove'], ids: ['a', 'b:booked', 'b', 'c', 'd'] });
    expect(completedBy('venue', facts(items), ['b:booked'])).toEqual({ kind: 'OWN', names: ['Our garden'], ids: ['a', 'c', 'd'] });
    expect(completedBy('venue', facts(items), ['b:booked', 'd'])).toEqual({ kind: 'CHOSEN', names: ['Rosewood'], ids: ['a', 'c'] });
  });

  it('CHK-AUTO-03 a listing that is gone no longer counts, a confirmed booking of it does', () => {
    expect(kind('venue', facts([chosen({ available: false })]))).toBeNull();
    expect(kind('venue', facts([chosen({ available: false, booked: true })]))).toBe('BOOKED');
  });

  it('CHK-AUTO-04 make-up, invitations and the cake are told apart from other things in their category', () => {
    const other = (over: Partial<ChosenService>) => facts([chosen({ category: 'OTHER_SERVICES', ...over })]);
    const beauty = other({ title: 'Bridal look', name: 'Glow Bridal Beauty', tags: ['service:makeup', 'service:hair'] });
    expect([kind('makeup', beauty), kind('invitations', beauty)]).toEqual(['CHOSEN', null]);
    const printer = ['service:stationery', 'service:favours'];
    expect(kind('invitations', other({ title: 'Invitations', tags: printer }))).toBe('CHOSEN');
    expect(kind('invitations', other({ title: 'Guest favours', tags: printer }))).toBeNull();
    // Something of the customer's own, arranged elsewhere, is recognised by its name.
    expect(kind('makeup', other({ title: 'Makeup by my cousin', own: true }))).toBe('OWN');
    expect(kind('makeup', other({ title: 'Full planning', tags: ['service:planning'] }))).toBeNull();

    const cake = facts([chosen({ category: 'FOOD_CATERING', title: 'Celebration cakes', tags: ['cuisine:pastry', 'service:dessert-table'] })]);
    expect([kind('cake', cake), kind('food', cake)]).toEqual(['CHOSEN', null]);
    const feast = facts([chosen({ category: 'FOOD_CATERING', title: 'Wedding feast', tags: ['cuisine:ethiopian', 'service:buffet'] })]);
    expect([kind('cake', feast), kind('food', feast)]).toEqual([null, 'CHOSEN']);
  });

  it('CHK-AUTO-05 the guest list, the budget and the agenda follow the event', () => {
    const keys = ['guest-list', 'set-budget', 'agenda'];
    expect(keys.map((k) => kind(k, facts()))).toEqual([null, null, null]);
    expect(keys.map((k) => kind(k, facts([], { guests: 1 })))).toEqual(['GUESTS', null, null]);
    expect(keys.map((k) => kind(k, facts([], { hasBudget: true })))).toEqual([null, 'BUDGET', null]);
    expect(keys.map((k) => kind(k, facts([], { planned: 2 })))).toEqual([null, null, 'SCHEDULE']);
  });

  it('CHK-AUTO-06 unticked by hand it stays open for that choice, and a new choice ticks it again', () => {
    const first = facts([chosen({ id: 'a' })]);
    expect(completedBy('venue', first, ['a'])).toBeNull();
    expect(completedBy('venue', facts([chosen({ id: 'a' }), chosen({ id: 'b', name: 'Rosewood' })]), ['a'])).toMatchObject({ kind: 'CHOSEN', names: ['Rosewood'] });
    expect(kind('set-budget', facts([], { hasBudget: true }), ['budget'])).toBeNull();
    expect(kind('agenda', facts([], { planned: 1 }), ['schedule'])).toBeNull();
  });

  it('CHK-AUTO-07 booking what it was unticked for ticks it; unticked once booked, it also stays open after a cancellation', () => {
    const inChoices = facts([chosen({ id: 'a' })]);
    const booked = facts([chosen({ id: 'a', booked: true })]);
    const whenChosen = completedBy('venue', inChoices)!.ids;
    expect(completedBy('venue', inChoices, whenChosen)).toBeNull();
    expect(completedBy('venue', booked, whenChosen)).toMatchObject({ kind: 'BOOKED', names: ['Azure Cove Resort'] });
    const whenBooked = completedBy('venue', booked)!.ids;
    expect(completedBy('venue', booked, whenBooked)).toBeNull();
    expect(completedBy('venue', inChoices, whenBooked)).toBeNull();
  });
});

describe('CHK-SUM an item and the whole list', () => {
  const row = (over: Partial<Parameters<typeof withCompletion>[0]>) => ({ status: 'TODO' as const, suggestedKey: 'venue', reopenedFor: [], ...over });

  it('CHK-SUM-01 an open recommendation is done once arranged; own items and decisions made by hand are kept', () => {
    const f = facts([chosen({ booked: true })]);
    expect(withCompletion(row({}), f)).toEqual({ status: 'DONE', completedBy: { kind: 'BOOKED', names: ['Azure Cove Resort'] } });
    expect(withCompletion(row({ status: 'IN_PROGRESS' }), f).status).toBe('DONE');
    expect(withCompletion(row({}), facts())).toEqual({ status: 'TODO', completedBy: null });
    expect(withCompletion(row({ status: 'DONE' }), facts())).toEqual({ status: 'DONE', completedBy: null });
    expect(withCompletion(row({ status: 'NOT_NEEDED' }), f)).toEqual({ status: 'NOT_NEEDED', completedBy: null });
    expect(withCompletion(row({ suggestedKey: null }), f)).toEqual({ status: 'TODO', completedBy: null });
    expect(withCompletion(row({ reopenedFor: ['i1'] }), facts([chosen({})]))).toEqual({ status: 'TODO', completedBy: null });
  });

  it('CHK-SUM-02 counts what is done and what is left, without steps of a task or things not needed', () => {
    const t = (title: string, status: 'TODO' | 'IN_PROGRESS' | 'DONE' | 'NOT_NEEDED', parentId: string | null = null) => ({ title, status, parentId });
    expect(checklistSummary([t('Venue', 'DONE'), t('Cake', 'TODO'), t('Music', 'IN_PROGRESS'), t('Call them', 'TODO', 'p'), t('Cars', 'NOT_NEEDED')])).toEqual({
      total: 3, done: ['Venue'], left: ['Cake', 'Music'],
    });
    expect(checklistSummary([])).toEqual({ total: 0, done: [], left: [] });
  });
});
