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

/** The first design of a kind is the one an event starts with. A key is what a saved invitation remembers: a design may be redrawn and renamed, its key stays. */
export const INVITATION_DESIGNS: readonly InvitationDesign[] = [
  design('WEDDING', 'cathedral-veil', 'Cathedral veil', 'A bride, her veil and morning light'),
  design('WEDDING', 'garden-vows', 'Garden vows', 'Garden roses in soft daylight'),
  design('WEDDING', 'moonlit-waltz', 'Moonlit waltz', 'A first dance beside a still lake'),
  design('WEDDING', 'gilded-wreath', 'Gilded wreath', 'Gold leaves and pearls on burgundy leather'),
  design('ENGAGEMENT', 'the-ring', 'The ring', 'A diamond at rest on champagne silk'),
  design('ENGAGEMENT', 'first-toast', 'First toast', 'Two glasses in the last of the sun'),
  design('ANNIVERSARY', 'two-trees', 'Two trees', 'Two trees side by side in morning mist'),
  design('ANNIVERSARY', 'table-for-two', 'Table for two', 'Candlelight on a table laid for two'),
  design('BIRTHDAY', 'make-a-wish', 'Make a wish', 'Pressed flowers and three fine candles'),
  design('BIRTHDAY', 'balloon-lift', 'Silk and air', 'Pearl balloons on long silk ribbons'),
  design('GRADUATION', 'caps-in-the-air', 'Velvet and gold', 'A velvet cap and its gold tassel'),
  design('GRADUATION', 'laurel-seal', 'Laurel', 'Laurel branches pressed into ivory paper'),
  design('CONCERT', 'main-stage', 'First light', 'One microphone in a single beam of light'),
  design('CONCERT', 'on-the-record', 'On the record', 'Light in the grooves of a black record'),
  design('CORPORATE', 'atrium', 'Atrium', 'Curved white stone and morning light'),
  design('CORPORATE', 'keynote', 'Folded ink', 'Dark paper in fine pleats, edged with gold'),
  design('GATHERING', 'long-table', 'Long table', 'One long table laid at dusk'),
  design('GATHERING', 'coffee-ceremony', 'Fine porcelain', 'White porcelain, gold rims and fresh coffee'),
  design('PARTY', 'mirror-ball', 'Mirror light', 'Points of light across dark velvet'),
  design('PARTY', 'cocktail-hour', 'Cocktail hour', 'A crystal coupe, brass and emerald velvet'),
  design('TRIP', 'boarding-pass', 'Above the clouds', 'A sea of cloud at first light'),
  design('TRIP', 'high-country', 'High country', 'Mountain ridges, one behind the other'),
  design('OCCASION', 'paper-lanterns', 'Paper lanterns', 'Lanterns rising over still water'),
  design('OCCASION', 'silk-ribbon', 'Silk ribbon', 'A sealed ribbon across ivory silk'),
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
    message: 'We would be honoured to have you beside us as we make our vows, and to celebrate with you long into the evening.',
    question: 'Will you be there when we say yes?',
  },
  ENGAGEMENT: {
    intro: 'We said yes',
    greeting: 'Dear',
    message: 'One quiet question, one certain answer. We would love you to be among the first to raise a glass with us.',
    question: 'Will you raise a glass with us?',
  },
  ANNIVERSARY: {
    intro: 'Still choosing each other',
    greeting: 'Dear',
    message: 'You have been part of our years together. Spend this day with us as we begin the next one.',
    question: 'Will you celebrate the years with us?',
  },
  BIRTHDAY: {
    intro: 'Come and celebrate',
    greeting: 'Dear',
    message: 'Another year, and the best reason to gather the people I love. I would be so happy to have you there.',
    question: 'Will you celebrate with me?',
  },
  GRADUATION: {
    intro: 'With pride and gratitude',
    greeting: 'Dear',
    message: 'After years of work comes a day to be proud of. You helped along the way, and it would mean a great deal to have you there.',
    question: 'Will you share this day with us?',
  },
  CONCERT: {
    intro: 'One night, live',
    greeting: 'Dear',
    message: 'The room goes dark, a single light comes up and the first note is played. A place is being kept for you.',
    question: 'Shall we keep your place?',
  },
  CORPORATE: {
    intro: 'The pleasure of your company',
    greeting: 'Dear',
    message: 'We would be pleased to welcome you for a programme of ideas and good conversation, and to introduce you to the people behind the work.',
    question: 'May we expect you?',
  },
  GATHERING: {
    intro: 'Our door is open',
    greeting: 'Dear',
    message: 'There is a place for you at our table. Bring your stories, and stay as long as you like.',
    question: 'Shall we set a place for you?',
  },
  PARTY: {
    intro: 'The night is ours',
    greeting: 'Dear',
    message: 'Good music, good company and no reason to leave early. Dress beautifully, and dance with us.',
    question: 'Will you join us for the night?',
  },
  TRIP: {
    intro: 'A journey together',
    greeting: 'Dear',
    message: 'The route is drawn and a seat is waiting for you. Come and see somewhere new with us.',
    question: 'Are you coming with us?',
  },
  OCCASION: {
    intro: 'You are warmly invited',
    greeting: 'Dear',
    message: 'We are bringing together the people who matter to us, and it would not be the same without you.',
    question: 'Will you join us?',
  },
};
