import type { LocationKind, PlanCategory, WorkspaceEventType } from './workspace.js';

/**
 * What an event of each kind commonly needs. These are put on the event's checklist when it is created;
 * the customer keeps what fits, removes the rest and adds anything missing.
 */
export interface Recommendation {
  /** Stable name of the recommendation, stored with the checklist item. */
  key: string;
  title: string;
  hint: string;
  /** Usually arranged this many days before the event. */
  daysBefore: number;
  /** Arranged by choosing or booking something in this category. */
  category?: PlanCategory;
  /** The filter that shows the right suppliers within the category. */
  tag?: string;
  /** Arranged in this section of the event. */
  section?: 'guests' | 'budget' | 'schedule';
  /** Text of the link that leads there. */
  cta?: string;
}

const R = {
  venue: { key: 'venue', title: 'Venue', hint: 'The place where it all happens', daysBefore: 180, category: 'VENUES', cta: 'Browse venues' },
  food: { key: 'food', title: 'Food & drinks', hint: 'A menu your guests will remember', daysBefore: 90, category: 'FOOD_CATERING', cta: 'Browse catering' },
  cake: { key: 'cake', title: 'Cake', hint: 'Baked and decorated your way', daysBefore: 21, category: 'FOOD_CATERING', tag: 'cuisine:pastry', cta: 'Browse cakes' },
  decoration: { key: 'decoration', title: 'Decoration & flowers', hint: 'Flowers, lights and the look of the day', daysBefore: 60, category: 'DECORATION_SETUP', cta: 'Browse decoration' },
  photography: { key: 'photography', title: 'Photography & video', hint: 'Somebody to keep the moments', daysBefore: 120, category: 'PHOTOGRAPHY_MEDIA', cta: 'Browse photographers' },
  makeup: { key: 'makeup', title: 'Make-up & hair', hint: 'An artist for the day, and a trial before it', daysBefore: 60, category: 'OTHER_SERVICES', tag: 'service:makeup', cta: 'Browse artists' },
  transport: { key: 'transport', title: 'Transportation', hint: 'Cars for you, or a ride for your guests', daysBefore: 45, category: 'TRANSPORTATION', cta: 'Browse cars' },
  entertainment: { key: 'entertainment', title: 'Music & entertainment', hint: 'A band, a DJ or a show', daysBefore: 60, category: 'ENTERTAINMENT', cta: 'Browse music' },
  invitations: { key: 'invitations', title: 'Invitations', hint: 'Designed, printed and sent in good time', daysBefore: 70, category: 'OTHER_SERVICES', tag: 'service:stationery', cta: 'Browse invitations' },
  stay: { key: 'stay', title: 'Accommodation', hint: 'Rooms for everybody who travels', daysBefore: 45, category: 'ACCOMMODATION', cta: 'Browse rooms' },
  rentals: { key: 'rentals', title: 'Sound, lights & equipment', hint: 'Stage, screens, tents and furniture', daysBefore: 45, category: 'RENTALS_EQUIPMENT', cta: 'Browse equipment' },
  activities: { key: 'activities', title: 'Activities', hint: 'Something to do together', daysBefore: 21, category: 'ACTIVITIES_EXPERIENCES', cta: 'Browse activities' },
  guests: { key: 'guest-list', title: 'Guest list', hint: 'Who should be there', daysBefore: 60, section: 'guests', cta: 'Open guest list' },
  budget: { key: 'set-budget', title: 'Budget', hint: 'What you would like to spend overall', daysBefore: 90, section: 'budget', cta: 'Set a budget' },
  agenda: { key: 'agenda', title: 'Agenda', hint: 'The order of the day, from arrival to close', daysBefore: 21, section: 'schedule', cta: 'Open schedule' },
  permits: { key: 'permits', title: 'Permits & security', hint: 'Permission for the site and people to keep it safe', daysBefore: 90 },
  documents: { key: 'documents', title: 'Travel documents', hint: 'Passports, visas and insurance', daysBefore: 45 },
} satisfies Record<string, Recommendation>;

/** Most important first; the checklist keeps this order. */
export const RECOMMENDATIONS: Readonly<Record<WorkspaceEventType, readonly Recommendation[]>> = {
  WEDDING: [R.venue, R.food, R.cake, R.decoration, R.photography, R.makeup, R.transport, R.entertainment, R.invitations, R.guests, R.budget],
  ENGAGEMENT: [R.venue, R.food, R.decoration, R.photography, R.makeup, R.entertainment, R.transport, R.guests],
  ANNIVERSARY: [R.venue, R.food, R.cake, R.decoration, R.photography, R.entertainment, R.invitations, R.guests],
  BIRTHDAY: [R.venue, R.cake, R.food, R.decoration, R.entertainment, R.photography, R.guests],
  GRADUATION: [R.venue, R.food, R.cake, R.decoration, R.photography, R.makeup, R.entertainment, R.guests],
  TRIP: [R.transport, R.stay, R.activities, R.documents, R.budget],
  CORPORATE: [R.venue, R.food, R.rentals, R.decoration, R.photography, R.transport, R.agenda, R.guests, R.budget],
  FESTIVAL: [R.venue, R.entertainment, R.rentals, R.food, R.transport, R.photography, R.permits, R.budget],
  FAMILY: [R.venue, R.food, R.stay, R.activities, R.photography, R.guests],
  PRIVATE_PARTY: [R.venue, R.food, R.entertainment, R.decoration, R.guests],
  CUSTOM: [R.venue, R.food, R.photography, R.transport, R.guests, R.budget],
};

const BY_KEY = new Map<string, Recommendation>(Object.values(R).map((r) => [r.key, r]));
export const recommendationFor = (key: string): Recommendation | undefined => BY_KEY.get(key);

/** What to recommend for an event: at home, at the office or at a place of one's own no venue is needed. */
export function recommendedFor(type: WorkspaceEventType, place: LocationKind): readonly Recommendation[] {
  const placeKnown = place === 'HOME' || place === 'OFFICE' || place === 'OTHER';
  return placeKnown ? RECOMMENDATIONS[type].filter((r) => r.category !== 'VENUES') : RECOMMENDATIONS[type];
}
