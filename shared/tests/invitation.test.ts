import { describe, expect, it } from 'vitest';
import {
  INVITATION_DESIGNS,
  INVITATION_KINDS,
  INVITATION_WORDING,
  WORKSPACE_EVENT_TYPES,
  answersClosed,
  designsFor,
  greetGuest,
  invitationDate,
  invitationDesign,
  invitationKindFor,
  invitationWords,
  saveGuestInvitationSchema,
  type InvitationKind,
  type WorkspaceEventType,
} from '../src/index.js';

describe('INV-CAT an invitation follows the kind of event', () => {
  it('INV-CAT-01 every event type has an invitation of its own', () => {
    const expected: Record<WorkspaceEventType, InvitationKind> = {
      WEDDING: 'WEDDING',
      ENGAGEMENT: 'ENGAGEMENT',
      ANNIVERSARY: 'ANNIVERSARY',
      BIRTHDAY: 'BIRTHDAY',
      GRADUATION: 'GRADUATION',
      TRIP: 'TRIP',
      CORPORATE: 'CORPORATE',
      FESTIVAL: 'CONCERT',
      FAMILY: 'GATHERING',
      PRIVATE_PARTY: 'PARTY',
      CUSTOM: 'OCCASION',
    };
    for (const type of WORKSPACE_EVENT_TYPES) expect(invitationKindFor(type, null), type).toBe(expected[type]);
  });

  it.each([
    ['Jazz concert in the park', 'CONCERT'],
    ['Our wedding reception', 'WEDDING'],
    ['የሰርግ ጥሪ', 'WEDDING'],
    ['ልደት', 'BIRTHDAY'],
    ['10th anniversary dinner', 'ANNIVERSARY'],
    ['Graduation lunch', 'GRADUATION'],
    ['Engagement (Shimagile)', 'ENGAGEMENT'],
    ['Company conference', 'CORPORATE'],
    ['Family reunion', 'GATHERING'],
    ['House party', 'PARTY'],
    ['Weekend trip to Lalibela', 'TRIP'],
    ['Book launch for my mother', 'OCCASION'],
    ['Tripod workshop', 'OCCASION'],
  ] as const)('INV-CAT-02 a custom event called “%s” is recognised as %s', (label, kind) => {
    expect(invitationKindFor('CUSTOM', label)).toBe(kind);
  });

  it('INV-CAT-03 the words of a custom event never override a type the owner chose', () => {
    expect(invitationKindFor('CORPORATE', 'wedding')).toBe('CORPORATE');
  });

  it('INV-CAT-04 every kind offers a choice of designs, and no two designs share a key or a name', () => {
    for (const kind of INVITATION_KINDS) expect(designsFor(kind).length, kind).toBeGreaterThanOrEqual(2);
    expect(new Set(INVITATION_DESIGNS.map((d) => d.key)).size).toBe(INVITATION_DESIGNS.length);
    expect(new Set(INVITATION_DESIGNS.map((d) => d.name)).size).toBe(INVITATION_DESIGNS.length);
  });

  it('INV-CAT-05 a design of another kind gives way to the first design of this kind', () => {
    const [first, second] = designsFor('WEDDING');
    expect(invitationDesign('WEDDING', second!.key)).toBe(second);
    expect(invitationDesign('WEDDING', null)).toBe(first);
    expect(invitationDesign('WEDDING', designsFor('BIRTHDAY')[0]!.key)).toBe(first);
  });

  it('INV-CAT-06 each kind is worded differently', () => {
    const messages = INVITATION_KINDS.map((k) => INVITATION_WORDING[k].message);
    expect(new Set(messages).size).toBe(INVITATION_KINDS.length);
    for (const k of INVITATION_KINDS) {
      const w = INVITATION_WORDING[k];
      for (const line of [w.intro, w.greeting, w.message, w.question]) expect(line.trim(), k).not.toBe('');
      // The guest's name is put after the greeting: it must not bring its own punctuation.
      expect(w.greeting).toMatch(/[\p{L}]$/u);
    }
  });
});

describe('INV-TXT what an invitation says', () => {
  const automatic = { title: 'Selam & Dawit', intro: 'Together', greeting: 'Dear', message: 'Come.', time: 'Dinner', place: null };
  const nothing = { title: null, intro: null, greeting: null, message: null, time: null, place: null };

  it('INV-TXT-01 follows the event until the planner writes something, and an empty line is left out', () => {
    expect(invitationWords({ own: nothing, automatic })).toEqual(automatic);
    expect(invitationWords({ own: { ...nothing, message: 'Ours.', intro: '', time: '', place: 'Bole' }, automatic })).toEqual({ ...automatic, message: 'Ours.', intro: '', time: null, place: 'Bole' });
  });

  it.each([
    ['Dear', 'Meron Alemu', 'Dear Meron Alemu,'],
    ['ውድ', 'ሜሮን', 'ውድ ሜሮን,'],
    ['', 'Meron', 'Meron,'],
    ['Dear', null, 'Dear guest,'],
  ])('INV-TXT-02 greets “%s” + %s as “%s”', (greeting, name, line) => {
    expect(greetGuest(greeting, name)).toBe(line);
  });

  it.each([
    ['2027-03-20', null, 'Saturday, 20 March 2027'],
    ['2027-03-20', '2027-03-20', 'Saturday, 20 March 2027'],
    ['2027-03-20', '2027-03-22', '20 – 22 March 2027'],
    ['2027-02-28', '2027-03-02', '28 February – 2 March 2027'],
    ['2026-12-31', '2027-01-01', '31 December 2026 – 1 January 2027'],
    [null, null, null],
  ])('INV-TXT-03 the date %s – %s reads “%s”', (start, end, text) => {
    expect(invitationDate(start, end)).toBe(text);
  });

  it('INV-TXT-04 answers are taken until the last day is over everywhere', () => {
    expect(answersClosed(null, null, new Date('2030-01-01T00:00:00Z'))).toBe(false);
    expect(answersClosed('2027-03-20', '2027-03-21', new Date('2027-03-22T11:59:00Z'))).toBe(false);
    expect(answersClosed('2027-03-20', '2027-03-21', new Date('2027-03-22T12:00:00Z'))).toBe(true);
  });

  it('INV-TXT-05 an emptied title goes back to the event’s name; unknown designs and extra fields are refused', () => {
    const input = { ...nothing, design: 'garden-vows', pictureId: null, maxPlusOnes: 1, askDietary: true, version: 0 };
    expect(saveGuestInvitationSchema.parse({ ...input, title: '  ' }).title).toBeNull();
    expect(saveGuestInvitationSchema.safeParse({ ...input, design: 'nope' }).success).toBe(false);
    expect(saveGuestInvitationSchema.safeParse({ ...input, openToken: 'x' }).success).toBe(false);
  });
});
