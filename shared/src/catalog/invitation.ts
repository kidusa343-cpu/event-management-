import type { WorkspaceEventType } from './workspace.js';

/**
 * Guest invitations: which kind of invitation an event gets, the designs to choose from and the words each
 * starts with. The drawings live in the web app (frontend/src/components/invitation); the API only stores
 * the key of the chosen design.
 */

export const INVITATION_KINDS = ['WEDDING', 'ENGAGEMENT', 'ANNIVERSARY', 'BIRTHDAY', 'GRADUATION', 'CONCERT', 'CORPORATE', 'GATHERING', 'PARTY', 'TRIP', 'OCCASION'] as const;
export type InvitationKind = (typeof INVITATION_KINDS)[number];

const KIND_OF_TYPE: Readonly<Record<WorkspaceEventType, InvitationKind>> = {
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

/**
 * What a custom event is called often says what it is. The first match wins, so the narrower occasions come
 * first: a "wedding anniversary" is an anniversary, an "engagement party" an engagement.
 */
const KIND_WORDS: readonly (readonly [InvitationKind, readonly string[]])[] = [
  ['ANNIVERSARY', ['anniversary', 'anniversaries', 'jubilee']],
  ['ENGAGEMENT', ['engagement', 'engaged', 'proposal', 'shimagile', 'shimgelena', 'ሽምግልና', 'ቀለበት']],
  ['WEDDING', ['wedding', 'marriage', 'nikah', 'bridal', 'melse', 'mels', 'serg', 'ሰርግ', 'የሰርግ', 'ጋብቻ', 'የጋብቻ', 'መልስ']],
  ['BIRTHDAY', ['birthday', 'bday', 'lidet', 'ልደት', 'የልደት']],
  ['GRADUATION', ['graduation', 'graduating', 'commencement', 'ምርቃት', 'የምርቃት', 'ምረቃ', 'የምረቃ']],
  ['CONCERT', ['concert', 'festival', 'gig', 'recital', 'jazz', 'dj', 'ኮንሰርት', 'የኮንሰርት', 'ፌስቲቫል']],
  ['CORPORATE', ['corporate', 'company', 'business', 'conference', 'seminar', 'summit', 'ስብሰባ']],
  ['TRIP', ['trip', 'travel', 'holiday', 'vacation', 'tour', 'safari', 'hike', 'getaway', 'ጉዞ', 'የጉዞ']],
  ['GATHERING', ['gathering', 'family', 'reunion', 'dinner', 'lunch', 'brunch', 'picnic', 'barbecue', 'coffee', 'mahber', 'ማህበር', 'ቤተሰብ', 'የቤተሰብ']],
  ['PARTY', ['party', 'disco', 'celebration', 'ፓርቲ']],
];

/** The kind of invitation for an event. Only a custom event is recognised by its words (`label`, else its name). */
export function invitationKindFor(type: WorkspaceEventType, label: string | null): InvitationKind {
  if (type !== 'CUSTOM' || !label) return KIND_OF_TYPE[type];
  const words = new Set(label.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? []);
  return KIND_WORDS.find(([, known]) => known.some((w) => words.has(w)))?.[0] ?? 'OCCASION';
}

export interface InvitationDesign {
  key: string;
  kind: InvitationKind;
  name: string;
  /** One line that tells two designs of a kind apart. */
  blurb: string;
}

const design = (kind: InvitationKind, key: string, name: string, blurb: string): InvitationDesign => ({ kind, key, name, blurb });

/** The first design of a kind is the one an event starts with. */
export const INVITATION_DESIGNS: readonly InvitationDesign[] = [
  design('WEDDING', 'garden-vows', 'Garden vows', 'Bride and groom under an arch of roses'),
  design('WEDDING', 'moonlit-waltz', 'Moonlit waltz', 'The first dance by a lake at night'),
  design('WEDDING', 'gilded-wreath', 'Gilded wreath', 'Your initials in a wreath drawn in gold'),
  design('ENGAGEMENT', 'the-ring', 'The ring', 'A diamond turning in the light'),
  design('ENGAGEMENT', 'first-toast', 'First toast', 'Two glasses meet and the bubbles rise'),
  design('ANNIVERSARY', 'two-trees', 'Two trees', 'Two trees that have grown into one'),
  design('ANNIVERSARY', 'table-for-two', 'Table for two', 'Candlelight, still the same table'),
  design('BIRTHDAY', 'make-a-wish', 'Make a wish', 'A tall cake and candles to blow out'),
  design('BIRTHDAY', 'balloon-lift', 'Balloon lift', 'A bunch of balloons carries the card away'),
  design('GRADUATION', 'caps-in-the-air', 'Caps in the air', 'The moment everyone throws their cap'),
  design('GRADUATION', 'laurel-seal', 'Laurel seal', 'An engraved diploma with a seal'),
  design('CONCERT', 'main-stage', 'Main stage', 'Light beams over a singing crowd'),
  design('CONCERT', 'on-the-record', 'On the record', 'A record spinning in its sleeve'),
  design('CORPORATE', 'atrium', 'Atrium', 'Architecture drawn in fine lines'),
  design('CORPORATE', 'keynote', 'Keynote', 'One strong shape and room for the facts'),
  design('GATHERING', 'long-table', 'Long table', 'Everyone at one table under the lights'),
  design('GATHERING', 'coffee-ceremony', 'Coffee ceremony', 'The jebena pours and everybody stays'),
  design('PARTY', 'mirror-ball', 'Mirror ball', 'The lights go down and the ball turns'),
  design('PARTY', 'cocktail-hour', 'Cocktail hour', 'A night in the style of 1925'),
  design('TRIP', 'boarding-pass', 'Boarding pass', 'A ticket with your guest’s name on it'),
  design('TRIP', 'high-country', 'High country', 'Balloons over the mountains at sunrise'),
  design('OCCASION', 'paper-lanterns', 'Paper lanterns', 'Lanterns let go into the evening'),
  design('OCCASION', 'silk-ribbon', 'Silk ribbon', 'A wrapped card tied with a ribbon'),
];

export const designsFor = (kind: InvitationKind): readonly InvitationDesign[] => INVITATION_DESIGNS.filter((d) => d.kind === kind);

/** The chosen design, or the first of the kind when none was chosen or the event has become something else. */
export function invitationDesign(kind: InvitationKind, key: string | null): InvitationDesign {
  const designs = designsFor(kind);
  return designs.find((d) => d.key === key) ?? designs[0]!;
}

export interface InvitationWording {
  /** Above the title. */
  intro: string;
  /** Before the guest's name: "Dear Selam,". */
  greeting: string;
  message: string;
  /** Above the three answers. */
  question: string;
}

export const INVITATION_WORDING: Readonly<Record<InvitationKind, InvitationWording>> = {
  WEDDING: {
    intro: 'Together with their families',
    greeting: 'Dear',
    message: 'With joyful hearts we ask you to be with us as we make our vows, and to stay for the dancing.',
    question: 'Will you be there when we say yes?',
  },
  ENGAGEMENT: {
    intro: 'We said yes',
    greeting: 'Dear',
    message: 'One question, one answer, and now a reason to celebrate. Come and raise the first glass with us.',
    question: 'Will you raise a glass with us?',
  },
  ANNIVERSARY: {
    intro: 'Still choosing each other',
    greeting: 'Dear',
    message: 'You have been part of our years together. Spend this evening with us and help us begin the next one.',
    question: 'Will you celebrate the years with us?',
  },
  BIRTHDAY: {
    intro: 'There will be cake',
    greeting: 'Hello',
    message: 'Another trip around the sun calls for candles, loud singing and all the people I like best. That means you.',
    question: 'Are you coming to the party?',
  },
  GRADUATION: {
    intro: 'The hard part is done',
    greeting: 'Dear',
    message: 'After the lectures, the late nights and the last exam, it is time to celebrate. You helped more than you know, so please come.',
    question: 'Will you cheer with us?',
  },
  CONCERT: {
    intro: 'One night, live',
    greeting: 'Hey',
    message: 'The stage is set, the sound is loud and your name is on the list. Be there when the lights go down.',
    question: 'Are you in?',
  },
  CORPORATE: {
    intro: 'You are invited to join us',
    greeting: 'Dear',
    message: 'We would be pleased to welcome you for a programme of ideas, good conversation and time to meet the people behind the work.',
    question: 'May we expect you?',
  },
  GATHERING: {
    intro: 'Our door is open',
    greeting: 'Dear',
    message: 'There is a place for you at our table. Come hungry, bring your stories and stay as long as you like.',
    question: 'Shall we set a place for you?',
  },
  PARTY: {
    intro: 'The night is ours',
    greeting: 'Hi',
    message: 'Good music, good company and no reason to go home early. Dress up, turn up and dance.',
    question: 'Are you coming out tonight?',
  },
  TRIP: {
    intro: 'Pack your bags',
    greeting: 'Hi',
    message: 'The route is drawn and there is a seat with your name on it. Come and see somewhere new with us.',
    question: 'Are you coming along?',
  },
  OCCASION: {
    intro: 'You are warmly invited',
    greeting: 'Dear',
    message: 'We are bringing together the people who matter to us, and it would not be the same without you.',
    question: 'Will you join us?',
  },
};
