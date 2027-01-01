import {
  PLAN_CATEGORY_LABELS,
  VENDOR_CATEGORY_INFO,
  WORKSPACE_EVENT_TYPE_LABELS,
  isVendorCategory,
  type ItemPrice,
  type LocationKind,
  type PlanCategory,
  type PlanItem,
  type SuggestionKind,
  type Workspace,
  type WorkspaceEventType,
  type WorkspaceRole,
} from '@event-platform/shared';
import { formatPrice } from './vendor-format';

/** Real photography already published on the marketplace (credits in the public venues and vendors folders). */
export const EVENT_TYPE_PHOTOS: Readonly<Record<WorkspaceEventType, { url: string; alt: string }>> = {
  WEDDING: { url: '/vendors/golden-hour-studio/1.jpg', alt: 'Wedding guests throwing petals over a kissing couple' },
  ENGAGEMENT: { url: '/vendors/golden-hour-studio/5.jpg', alt: 'Two rings resting on pale roses' },
  ANNIVERSARY: { url: '/vendors/bloom-atelier/2.jpg', alt: 'Peach and white roses in a bouquet' },
  BIRTHDAY: { url: '/vendors/gala-light-and-balloon-studio/3.jpg', alt: 'A ceiling of colourful helium balloons' },
  GRADUATION: { url: '/vendors/lumen-and-linen-events/2.jpg', alt: 'A candlelit dinner table with orange balloons' },
  TRIP: { url: '/vendors/savanna-horizon-expeditions/1.jpg', alt: 'A safari vehicle in tall grass at sunset' },
  CORPORATE: { url: '/vendors/northstar-event-planning/3.jpg', alt: 'A packed event hall with a projection screen' },
  FESTIVAL: { url: '/vendors/stagecraft-av-rentals/2.jpg', alt: 'Stage lights beaming over a concert crowd' },
  FAMILY: { url: '/vendors/saba-table-catering/3.jpg', alt: 'Shared platters on a sunlit outdoor feast table' },
  PRIVATE_PARTY: { url: '/vendors/northstar-event-planning/4.jpg', alt: 'A crowd at an evening event under string lights' },
  CUSTOM: { url: '/vendors/skyward-balloon-flights/1.jpg', alt: 'Hot-air balloons rising into a clear blue sky' },
};

export const EVENT_TYPE_BLURBS: Readonly<Record<WorkspaceEventType, string>> = {
  WEDDING: 'Ceremony, reception and every detail in between',
  ENGAGEMENT: 'The yes, the rings and both families together',
  ANNIVERSARY: 'The years together, celebrated properly',
  BIRTHDAY: 'A milestone, a surprise or a simple celebration',
  GRADUATION: 'Years of work, celebrated with everyone who helped',
  TRIP: 'A getaway, an excursion or a group adventure',
  CORPORATE: 'Conferences, launches, retreats and team days',
  FESTIVAL: 'Stages, crowds, sound and lights',
  FAMILY: 'Reunions, holidays and gatherings at home',
  PRIVATE_PARTY: 'An evening with friends, your way',
  CUSTOM: 'Anything else you want to make happen',
};

export const LOCATION_PHOTOS: Readonly<Record<LocationKind, { url: string; alt: string }>> = {
  HOME: { url: '/vendors/hearth-and-haven-furniture-hire/1.jpg', alt: 'A bright lounge with armchairs and sofas' },
  OFFICE: { url: '/vendors/northstar-event-planning/1.jpg', alt: 'Planners around a table covered in sticky notes' },
  VENUE: { url: '/venues/grand-aurelia-ballroom/1.jpg', alt: 'A ballroom set for a banquet under chandeliers' },
  OTHER: { url: '/vendors/lumen-and-linen-events/4.jpg', alt: 'Two ceremony chairs dressed with flowers on a lawn' },
  UNDECIDED: { url: '/venues/alpine-lake-pavilion/1.jpg', alt: 'A timber deck with a mountain view at sunrise' },
};

export const CATEGORY_PHOTOS: Readonly<Record<PlanCategory, { url: string; alt: string }>> = {
  VENUES: { url: '/venues/rosewood-garden-estate/1.jpg', alt: 'A garden ceremony aisle lined with flowers' },
  FOOD_CATERING: { url: '/vendors/saba-table-catering/1.jpg', alt: 'Chafing dishes of hot buffet food at an event' },
  TRANSPORTATION: { url: '/vendors/meridian-chauffeurs/1.jpg', alt: 'A chauffeured car' },
  DECORATION_SETUP: { url: '/vendors/lumen-and-linen-events/1.jpg', alt: 'A reception hall with white draping and a chandelier' },
  PHOTOGRAPHY_MEDIA: { url: '/vendors/golden-hour-studio/2.jpg', alt: 'A bride and groom on a pebble beach' },
  RENTALS_EQUIPMENT: { url: '/vendors/stagecraft-av-rentals/1.jpg', alt: 'An outdoor stage truss with lights' },
  ACCOMMODATION: { url: '/vendors/acacia-crest-hotel/1.jpg', alt: 'A classic hotel bedroom' },
  ENTERTAINMENT: { url: '/vendors/velvet-groove-band/2.jpg', alt: 'A singer with a guitar under red stage light' },
  ACTIVITIES_EXPERIENCES: { url: '/vendors/skyward-balloon-flights/2.jpg', alt: 'Travellers photographing balloons at dawn' },
  OTHER_SERVICES: { url: '/vendors/northstar-event-planning/1.jpg', alt: 'Planners around a table' },
};

/** URL segment of each plan category inside My Planning. */
export const CATEGORY_SLUGS: Readonly<Record<PlanCategory, string>> = {
  VENUES: 'venues',
  ...(Object.fromEntries(Object.entries(VENDOR_CATEGORY_INFO).map(([k, v]) => [k, v.slug])) as Record<Exclude<PlanCategory, 'VENUES'>, string>),
};
export function categoryFromSlug(slug: string): PlanCategory | undefined {
  return (Object.entries(CATEGORY_SLUGS) as [PlanCategory, string][]).find(([, s]) => s === slug)?.[0];
}
/** Where to browse more of a category on the marketplace. */
export const marketplaceHref = (category: PlanCategory) => (isVendorCategory(category) ? `/explore/${VENDOR_CATEGORY_INFO[category].slug}` : '/venues');
/** The suggestion kind that fits an item of this category. */
export function suggestionKindFor(category: PlanCategory): SuggestionKind {
  if (category === 'VENUES') return 'PLACE';
  if (category === 'TRANSPORTATION') return 'TRANSPORT';
  if (category === 'ACTIVITIES_EXPERIENCES') return 'ACTIVITY';
  return 'VENDOR';
}
export const categoryLabel = (c: PlanCategory) => PLAN_CATEGORY_LABELS[c];

export const eventTypeLabel = (w: Pick<Workspace, 'eventType' | 'customTypeLabel'>) =>
  (w.eventType === 'CUSTOM' && w.customTypeLabel) || WORKSPACE_EVENT_TYPE_LABELS[w.eventType];

const DAY = 86_400_000;
const dateFmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts });

/** "Sat, 20 Mar 2027", "20 – 22 Mar 2027", "28 Feb – 2 Mar 2027"; null when undecided. */
export function formatEventDates(start: string | null, end: string | null): string | null {
  if (!start) return null;
  const s = new Date(`${start}T00:00:00Z`);
  if (!end || end === start) return dateFmt({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(s);
  const e = new Date(`${end}T00:00:00Z`);
  const sameMonth = s.getUTCMonth() === e.getUTCMonth() && s.getUTCFullYear() === e.getUTCFullYear();
  const left = dateFmt(sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' }).format(s);
  return `${left} – ${dateFmt({ day: 'numeric', month: 'short', year: 'numeric' }).format(e)}`;
}

/** "Today", "Tomorrow", "In 47 days", "3 days ago"; null without a date. */
export function countdown(start: string | null, today: Date): string | null {
  if (!start) return null;
  const days = Math.round((Date.parse(`${start}T00:00:00Z`) - Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) / DAY);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days > 1) return `In ${days} days`;
  return days === -1 ? 'Yesterday' : `${-days} days ago`;
}

export const AWAITING = 'Awaiting confirmation';

/** The amount to show for a price: never a made-up number when it is not known. */
export function priceText(price: Pick<ItemPrice, 'status' | 'currency' | 'totalMinor'>): string {
  if (price.status === 'AWAITING' || price.totalMinor === null || !price.currency) return AWAITING;
  return formatPrice(price.totalMinor, price.currency);
}

export const PRICE_STATUS_LABELS: Readonly<Record<ItemPrice['status'], string>> = {
  LISTED: 'Listed price',
  AWAITING: AWAITING,
  CUSTOM: 'Your own figure',
  BOOKED: 'Agreed booking price',
};

/** What a price is; one made up for testing is never called listed or agreed. */
export const priceLabel = (item: Pick<PlanItem, 'price' | 'flight'>): string => (item.flight?.sample ? 'Sample price' : PRICE_STATUS_LABELS[item.price.status]);

/** Short status line for an item: chosen/saved, how it is priced, and any listing problem. */
export function itemBadges(item: Pick<PlanItem, 'status' | 'source' | 'price' | 'listingState' | 'flight'>): { label: string; tone: 'confirmed' | 'pending' | 'neutral' | 'declined' }[] {
  const out: { label: string; tone: 'confirmed' | 'pending' | 'neutral' | 'declined' }[] = [];
  if (item.price.status === 'BOOKED') out.push({ label: item.flight?.sample ? 'Test booking' : 'Booked', tone: 'confirmed' });
  else out.push(item.status === 'SELECTED' ? { label: 'My Choices · not booked', tone: 'confirmed' } : { label: 'Maybe', tone: 'neutral' });
  if (item.source === 'CUSTOM') out.push({ label: 'Arranged by you', tone: 'neutral' });
  if (item.listingState === 'CHANGED') out.push({ label: 'New price to review', tone: 'pending' });
  if (item.listingState === 'UNAVAILABLE') out.push({ label: 'No longer available', tone: 'declined' });
  return out;
}

export const ROLE_DESCRIPTIONS: Readonly<Record<WorkspaceRole, string>> = {
  OWNER: 'Full control. Makes every final decision.',
  ADMIN: 'Helps manage tasks, guests, invitations and records; saves alternatives; suggests changes.',
  EDITOR: 'Adds ideas, suggests places and services, works on assigned tasks.',
  VIEWER: 'Can see the plan.',
};

export interface WorkspaceSection {
  key: string;
  label: string;
  href: (id: string) => string;
}

/** One workspace, one plan: the sections of the shell, in order. */
export const WORKSPACE_SECTIONS: readonly WorkspaceSection[] = [
  { key: 'overview', label: 'Overview', href: (id) => `/my-events/${id}/overview` },
  { key: 'schedule', label: 'Schedule', href: (id) => `/my-events/${id}/schedule` },
  { key: 'budget', label: 'Budget', href: (id) => `/my-events/${id}/budget` },
  { key: 'tasks', label: 'Checklist', href: (id) => `/my-events/${id}/tasks` },
  { key: 'ideas', label: 'Ideas', href: (id) => `/my-events/${id}/ideas` },
  { key: 'guests', label: 'Guests', href: (id) => `/my-events/${id}/guests` },
  { key: 'people', label: 'People & suggestions', href: (id) => `/my-events/${id}/people` },
  { key: 'records', label: 'My Records', href: (id) => `/my-events/${id}/records` },
];

/** "Abebe, Sara and 3 others" */
export function namesList(names: readonly string[], max = 2): string {
  if (names.length <= max) return names.join(' and ');
  return `${names.slice(0, max).join(', ')} and ${names.length - max} other${names.length - max === 1 ? '' : 's'}`;
}

export const timeOf = (iso: string, timeZone = 'UTC') => new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
export const dayOf = (iso: string, timeZone = 'UTC') =>
  new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
export const shortDate = (iso: string) => dateFmt({ day: 'numeric', month: 'short' }).format(new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso));

export function relativeTime(iso: string, now: Date): string {
  const mins = Math.round((now.getTime() - Date.parse(iso)) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days} d ago` : shortDate(iso);
}

/** Currencies a workspace budget or custom item may use (venues list USD/EUR/GBP, vendors ETB). */
export const WORKSPACE_CURRENCIES = ['ETB', 'USD', 'EUR', 'GBP'] as const;

/**
 * "1,250.50" → 125050 minor units; "" → null; anything else (negative, 3+ decimals, too large) → NaN.
 * Integer arithmetic on the digits avoids floating-point rounding.
 */
export function parseAmount(input: string): number | null {
  const v = input.replaceAll(',', '').replaceAll(' ', '').trim();
  if (v === '') return null;
  const m = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(v);
  if (!m) return Number.NaN;
  const minor = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return minor <= 2_000_000_000 ? minor : Number.NaN;
}

/** 125050 → "1250.50" for an input's default value. */
export const amountInput = (minor: number | null) => (minor === null ? '' : (minor / 100).toFixed(2).replace(/\.00$/, ''));

/** Trimmed text of a form field, or null when blank. */
export function fieldText(form: FormData, name: string): string | null {
  const v = form.get(name);
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t === '' ? null : t;
}

/** A local date + time from inputs → ISO instant (UTC, the workspace's frame of reference). */
export function toIso(date: string, time: string | null): string {
  return new Date(`${date}T${time ?? '00:00'}:00Z`).toISOString();
}

/** The files chosen in a form's file input (read from the input itself, not FormData). */
export function filesOf(form: HTMLFormElement, name: string): File[] {
  const input = form.elements.namedItem(name);
  return input instanceof HTMLInputElement && input.files ? [...input.files].filter((f) => f.size > 0) : [];
}
