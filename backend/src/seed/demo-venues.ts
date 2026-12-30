/**
 * Demonstration venue catalogue for local development.
 * Photos are real (Unsplash License, self-hosted under frontend/public/venues); names, pricing,
 * capacities, reviews and availability are SIMULATED and flagged `isDemo` — not verified with any venue.
 */
type Category = 'BALLROOM' | 'ROOFTOP' | 'TERRACE' | 'GARDEN' | 'VILLA' | 'HOTEL' | 'RESTAURANT' | 'LOFT' | 'WATERFRONT';
type EventType = 'WEDDING' | 'CORPORATE' | 'BIRTHDAY' | 'GALA' | 'CONFERENCE' | 'PRIVATE_DINNER' | 'PRODUCT_LAUNCH' | 'CELEBRATION';
type Setting = 'INDOOR' | 'OUTDOOR' | 'INDOOR_OUTDOOR';

export interface DemoSpace {
  name: string;
  setting: 'INDOOR' | 'OUTDOOR';
  areaSqm: number;
  lengthM?: number;
  widthM?: number;
  ceilingHeightM?: number;
  standing?: number;
  banquet?: number;
  theatre?: number;
  classroom?: number;
  cocktail?: number;
}

export interface DemoVenue {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  category: Category;
  setting: Setting;
  featured: boolean;
  address: string;
  city: string;
  region: string;
  country: string;
  timezone: string;
  currency: 'USD' | 'EUR' | 'GBP' | 'NOK';
  hourlyRateMinor: number;
  taxBasisPoints: number;
  depositBasisPoints: number;
  maxCapacity: number;
  eventTypes: EventType[];
  facilities: string[];
  accessibility: string[];
  parking: { available: boolean; spaces?: number; details: string };
  bookingConditions: string[];
  cancellationPolicy: string;
  slotStepMinutes: 15 | 30 | 60;
  minDurationMinutes: number;
  maxDurationMinutes: number;
  leadTimeMinutes: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  /** [dayOfWeek(0=Sun), open "HH:MM", close "HH:MM" (may pass midnight)] */
  hours: { days: number[]; open: string; close: string }[];
  /** Whose photos it shows, and which of them in what order; its own, in order, when left out. */
  photosFrom?: string;
  photoNumbers?: number[];
  images: string[];
  spaces: DemoSpace[];
  rules: { label: string; days: number[]; from: string; to: string; rateBasisPoints: number }[];
  fees: ({ label: string; fixedMinor: number } | { label: string; basisPoints: number })[];
  reviews: { author: string; rating: number; title: string; body: string; eventType?: EventType }[];
}

/** The n-th photo of a venue (1-based). */
export const venuePhoto = (v: DemoVenue, n: number): string => `/venues/${v.photosFrom ?? v.slug}/${v.photoNumbers?.[n - 1] ?? n}.jpg`;

const ALL = [0, 1, 2, 3, 4, 5, 6];
const WEEKEND = [5, 6];

export const DEMO_VENUES: DemoVenue[] = [
  {
    slug: 'grand-aurelia-ballroom',
    name: 'Grand Aurelia Ballroom',
    tagline: 'A gilded ballroom beneath crystal chandeliers',
    description:
      'Set within a restored nineteenth-century hotel, the Grand Aurelia pairs soaring ceilings and hand-cut crystal with a sprung dance floor and a dedicated banqueting kitchen. Built for weddings and galas that deserve a sense of ceremony.',
    category: 'BALLROOM', setting: 'INDOOR', featured: true,
    address: 'Kärntner Ring 9', city: 'Vienna', region: 'Vienna', country: 'Austria', timezone: 'Europe/Vienna', currency: 'EUR',
    hourlyRateMinor: 120_000, taxBasisPoints: 2000, depositBasisPoints: 3000, maxCapacity: 420,
    eventTypes: ['WEDDING', 'GALA', 'CORPORATE', 'CELEBRATION'],
    facilities: ['Crystal chandeliers', 'Sprung dance floor', 'Banqueting kitchen', 'Stage and AV rig', 'Bridal suite', 'Cloakroom'],
    accessibility: ['Step-free entrance', 'Passenger lift to all levels', 'Accessible restrooms', 'Hearing loop'],
    parking: { available: true, spaces: 80, details: 'Valet parking via the hotel forecourt; public garage 200 m.' },
    bookingConditions: ['In-house catering only', 'Music to end by 01:00', 'No open flames other than enclosed candles', 'Final guest numbers 14 days before'],
    cancellationPolicy: 'Deposit refundable up to 90 days before the event; 50 % of the total is payable for cancellations within 30 days.',
    slotStepMinutes: 30, minDurationMinutes: 240, maxDurationMinutes: 720, leadTimeMinutes: 7 * 1440, bufferBeforeMinutes: 120, bufferAfterMinutes: 90,
    hours: [{ days: ALL, open: '10:00', close: '26:00' }],
    images: ['The Grand Aurelia ballroom set for a banquet under chandeliers', 'Banquet table with floral centrepiece and glassware', 'Long reception table dressed with flowers', 'Table setting with candles and flowers'],
    spaces: [
      { name: 'Grand Ballroom', setting: 'INDOOR', areaSqm: 780, lengthM: 39, widthM: 20, ceilingHeightM: 9.5, standing: 600, banquet: 420, theatre: 550, classroom: 260, cocktail: 600 },
      { name: 'Mirror Salon', setting: 'INDOOR', areaSqm: 160, lengthM: 16, widthM: 10, ceilingHeightM: 5, standing: 120, banquet: 80, theatre: 110, cocktail: 120 },
    ],
    rules: [
      { label: 'Weekend evening', days: WEEKEND, from: '17:00', to: '24:00', rateBasisPoints: 14_000 },
      { label: 'Weekday daytime', days: [1, 2, 3, 4], from: '10:00', to: '16:00', rateBasisPoints: 8000 },
    ],
    fees: [{ label: 'Cleaning and reset', fixedMinor: 60_000 }, { label: 'Service charge', basisPoints: 800 }],
    reviews: [
      { author: 'Clara M.', rating: 5, title: 'Pure theatre', body: 'The room did half the work for us — guests gasped walking in.', eventType: 'WEDDING' },
      { author: 'Jonas R.', rating: 5, title: 'Flawless gala', body: 'Banqueting team handled 400 covers without a hitch.', eventType: 'GALA' },
      { author: 'Priya S.', rating: 4, title: 'Beautiful, plan the load-in', body: 'Stunning space; load-in through the service lift takes time.', eventType: 'CORPORATE' },
    ],
  },
  {
    slug: 'skyline-lake-terrace',
    name: 'Skyline Sea Terrace',
    tagline: 'Open-air dining above the Amalfi coastline',
    description:
      'A cliffside terrace with a retractable canopy, sweeping sea views and a sundeck for aperitivo hour. Long tables run the length of the balustrade for intimate dinners and rehearsal suppers.',
    category: 'TERRACE', setting: 'OUTDOOR', featured: true,
    address: 'Via Cristoforo Colombo 30', city: 'Positano', region: 'Campania', country: 'Italy', timezone: 'Europe/Rome', currency: 'EUR',
    hourlyRateMinor: 65_000, taxBasisPoints: 2200, depositBasisPoints: 2500, maxCapacity: 140,
    eventTypes: ['WEDDING', 'PRIVATE_DINNER', 'BIRTHDAY', 'CELEBRATION'],
    facilities: ['Retractable canopy', 'Sundeck', 'Outdoor bar', 'Festoon lighting', 'Heaters'],
    accessibility: ['Ramp access from the street', 'Accessible restroom'],
    parking: { available: false, details: 'No on-site parking; shuttle drop-off point 50 m away.' },
    bookingConditions: ['Amplified music to end by 23:00', 'Weather contingency: canopy closes in rain', 'Maximum 140 seated'],
    cancellationPolicy: 'Deposit refundable up to 60 days before the event.',
    slotStepMinutes: 30, minDurationMinutes: 180, maxDurationMinutes: 600, leadTimeMinutes: 3 * 1440, bufferBeforeMinutes: 60, bufferAfterMinutes: 60,
    hours: [{ days: ALL, open: '11:00', close: '24:00' }],
    images: ['Covered seaside terrace with dining tables', 'Sundeck with loungers overlooking the sea', 'Long dinner table with red napkins', 'Place settings with greenery garland'],
    spaces: [
      { name: 'Sea Terrace', setting: 'OUTDOOR', areaSqm: 320, lengthM: 32, widthM: 10, standing: 200, banquet: 140, cocktail: 200 },
      { name: 'Sundeck', setting: 'OUTDOOR', areaSqm: 120, standing: 80, cocktail: 80 },
    ],
    rules: [{ label: 'Sunset hours', days: ALL, from: '18:00', to: '21:00', rateBasisPoints: 13_000 }],
    fees: [{ label: 'Terrace dressing', fixedMinor: 35_000 }, { label: 'Service charge', basisPoints: 1000 }],
    reviews: [
      { author: 'Lucia B.', rating: 5, title: 'That sunset', body: 'We timed the toasts with the sunset — unforgettable.', eventType: 'WEDDING' },
      { author: 'Marco T.', rating: 4, title: 'Wonderful dinner', body: 'Stunning location; arrange transport, parking is scarce.', eventType: 'PRIVATE_DINNER' },
    ],
  },
  {
    slug: 'rosewood-garden-estate',
    name: 'Rosewood Garden Estate',
    tagline: 'Rose arbours and a classical pergola in the Cotswolds',
    description:
      'Three acres of walled English garden with a stone pergola, gravel promenades and a lawn for ceremonies. Ceremonies under the arbour flow into dinner in the orangery.',
    category: 'GARDEN', setting: 'INDOOR_OUTDOOR', featured: true,
    address: 'Hidcote Lane', city: 'Chipping Campden', region: 'Gloucestershire', country: 'United Kingdom', timezone: 'Europe/London', currency: 'GBP',
    hourlyRateMinor: 55_000, taxBasisPoints: 2000, depositBasisPoints: 3000, maxCapacity: 220,
    eventTypes: ['WEDDING', 'CELEBRATION', 'BIRTHDAY', 'GALA'],
    facilities: ['Ceremony arbour', 'Orangery', 'Marquee lawn', 'Bridal cottage', 'Garden lighting'],
    accessibility: ['Firm gravel paths', 'Accessible restrooms', 'Golf-buggy transfers on request'],
    parking: { available: true, spaces: 120, details: 'Free parking in the paddock car park.' },
    bookingConditions: ['Confetti must be biodegradable petals', 'Music to end by 23:30', 'Marquee hire booked separately'],
    cancellationPolicy: 'Deposit refundable up to 120 days before the event.',
    slotStepMinutes: 60, minDurationMinutes: 240, maxDurationMinutes: 720, leadTimeMinutes: 14 * 1440, bufferBeforeMinutes: 120, bufferAfterMinutes: 120,
    hours: [{ days: [3, 4, 5, 6, 0], open: '10:00', close: '24:00' }],
    images: ['Garden ceremony aisle lined with flowers', 'Classical pergola dressed for a ceremony', 'Rose-lined gravel promenade'],
    spaces: [
      { name: 'Arbour Lawn', setting: 'OUTDOOR', areaSqm: 900, standing: 300, theatre: 220 },
      { name: 'Orangery', setting: 'INDOOR', areaSqm: 280, lengthM: 28, widthM: 10, ceilingHeightM: 6, banquet: 180, cocktail: 250 },
    ],
    rules: [{ label: 'Saturday', days: [6], from: '00:00', to: '24:00', rateBasisPoints: 13_500 }],
    fees: [{ label: 'Garden preparation', fixedMinor: 45_000 }],
    reviews: [
      { author: 'Hannah W.', rating: 5, title: 'Like a storybook', body: 'The rose walk was in full bloom; our photographer was in heaven.', eventType: 'WEDDING' },
      { author: 'Oliver P.', rating: 5, title: 'Gracious hosts', body: 'Team moved everything to the orangery in minutes when it rained.', eventType: 'CELEBRATION' },
      { author: 'Amira K.', rating: 4, title: 'Lovely, rural', body: 'Gorgeous estate; arrange taxis home in advance.' },
    ],
  },
  {
    slug: 'villa-serena',
    name: 'Villa Serena',
    tagline: 'A modernist villa with infinity pool on the Costa del Sol',
    description:
      'Whitewashed terraces, a twenty-metre infinity pool and floor-to-ceiling glazing make Villa Serena a private setting for poolside receptions and weekend celebrations.',
    category: 'VILLA', setting: 'INDOOR_OUTDOOR', featured: false,
    address: 'Urbanización Sierra Blanca 14', city: 'Marbella', region: 'Andalusia', country: 'Spain', timezone: 'Europe/Madrid', currency: 'EUR',
    hourlyRateMinor: 48_000, taxBasisPoints: 2100, depositBasisPoints: 4000, maxCapacity: 120,
    eventTypes: ['WEDDING', 'BIRTHDAY', 'PRIVATE_DINNER', 'CELEBRATION', 'PRODUCT_LAUNCH'],
    facilities: ['Infinity pool', 'Outdoor kitchen', 'Pool terrace', 'Guest suites', 'Sound system'],
    accessibility: ['Ground-floor terrace is step-free', 'Pool area has steps'],
    parking: { available: true, spaces: 25, details: 'Private driveway; valet recommended over 60 guests.' },
    bookingConditions: ['Lifeguard required when the pool is open to guests', 'Neighbourhood noise curfew 24:00', 'No glass on the pool deck'],
    cancellationPolicy: 'Deposit non-refundable within 60 days of the event.',
    slotStepMinutes: 60, minDurationMinutes: 240, maxDurationMinutes: 720, leadTimeMinutes: 5 * 1440, bufferBeforeMinutes: 120, bufferAfterMinutes: 120,
    hours: [{ days: ALL, open: '10:00', close: '24:00' }],
    images: ['Modern white villa with infinity pool', 'Villa terraces above the pool', 'Glass-fronted villa beside the pool', 'Two-storey villa with pool and palms'],
    spaces: [
      { name: 'Pool Terrace', setting: 'OUTDOOR', areaSqm: 400, standing: 120, banquet: 90, cocktail: 120 },
      { name: 'Living Pavilion', setting: 'INDOOR', areaSqm: 140, ceilingHeightM: 4.2, banquet: 50, cocktail: 80 },
    ],
    rules: [{ label: 'Weekend', days: WEEKEND, from: '00:00', to: '24:00', rateBasisPoints: 12_500 }],
    fees: [{ label: 'Lifeguard', fixedMinor: 30_000 }, { label: 'Housekeeping', basisPoints: 600 }],
    reviews: [{ author: 'Sofía G.', rating: 5, title: 'Effortless', body: 'Felt like our own home for the day.', eventType: 'BIRTHDAY' }],
  },
  {
    slug: 'azure-cove-resort',
    name: 'Azure Cove Resort',
    tagline: 'Lagoon pools and palm-fringed decks in Bali',
    description:
      'A clifftop resort with tiered lagoon pools, timber pavilions and a beach club. Ideal for destination weddings and corporate retreats with on-site accommodation.',
    category: 'WATERFRONT', setting: 'INDOOR_OUTDOOR', featured: true,
    address: 'Jalan Pantai Suluban', city: 'Uluwatu', region: 'Bali', country: 'Indonesia', timezone: 'Asia/Makassar', currency: 'USD',
    hourlyRateMinor: 70_000, taxBasisPoints: 1100, depositBasisPoints: 3000, maxCapacity: 300,
    eventTypes: ['WEDDING', 'CORPORATE', 'CONFERENCE', 'CELEBRATION'],
    facilities: ['Lagoon pools', 'Beach club', 'Open-air pavilion', 'On-site rooms', 'Spa'],
    accessibility: ['Buggy transfers between levels', 'Accessible rooms available'],
    parking: { available: true, spaces: 60, details: 'Resort parking and coach bay.' },
    bookingConditions: ['Fireworks require permit', 'Outdoor music to end by 23:00', 'Minimum room block for over 150 guests'],
    cancellationPolicy: 'Deposit refundable up to 90 days before the event.',
    slotStepMinutes: 30, minDurationMinutes: 180, maxDurationMinutes: 720, leadTimeMinutes: 10 * 1440, bufferBeforeMinutes: 90, bufferAfterMinutes: 90,
    hours: [{ days: ALL, open: '08:00', close: '24:00' }],
    images: ['Lagoon pool on a clifftop above the ocean', 'Timber pavilion beside the pool', 'Resort pools beneath tropical mountains', 'Pool pavilion lit at dusk'],
    spaces: [
      { name: 'Cliff Lawn', setting: 'OUTDOOR', areaSqm: 1100, standing: 400, banquet: 300, theatre: 350 },
      { name: 'Teak Pavilion', setting: 'OUTDOOR', areaSqm: 360, banquet: 200, theatre: 260, classroom: 140 },
    ],
    rules: [{ label: 'Sunset ceremony window', days: ALL, from: '16:00', to: '19:00', rateBasisPoints: 12_000 }],
    fees: [{ label: 'Event coordination', fixedMinor: 50_000 }, { label: 'Service charge', basisPoints: 1000 }],
    reviews: [
      { author: 'Dewi A.', rating: 5, title: 'Paradise', body: 'Guests still talk about the lagoon pools.', eventType: 'WEDDING' },
      { author: 'Mark L.', rating: 4, title: 'Great retreat', body: 'Excellent for a three-day offsite; Wi-Fi patchy on the lawn.', eventType: 'CORPORATE' },
    ],
  },
  {
    slug: 'maison-ember',
    name: 'Maison Ember',
    tagline: 'Candlelit brasserie with a private mezzanine in Le Marais',
    description:
      'A warm, wood-panelled brasserie with an open kitchen, copper bar and a private mezzanine. Tasting menus and wine pairings by the in-house team.',
    category: 'RESTAURANT', setting: 'INDOOR', featured: false,
    address: '12 Rue Vieille du Temple', city: 'Paris', region: 'Île-de-France', country: 'France', timezone: 'Europe/Paris', currency: 'EUR',
    hourlyRateMinor: 35_000, taxBasisPoints: 2000, depositBasisPoints: 2000, maxCapacity: 90,
    eventTypes: ['PRIVATE_DINNER', 'BIRTHDAY', 'CORPORATE', 'PRODUCT_LAUNCH'],
    facilities: ['Open kitchen', 'Copper bar', 'Private mezzanine', 'Sommelier service', 'Background music system'],
    accessibility: ['Ground floor step-free', 'Mezzanine by stairs only'],
    parking: { available: false, details: 'Public car park Saint-Paul, 300 m.' },
    bookingConditions: ['Set menu required for groups over 20', 'No outside catering', 'Exclusive hire after 18:00 only'],
    cancellationPolicy: 'Deposit refundable up to 14 days before the event.',
    slotStepMinutes: 15, minDurationMinutes: 120, maxDurationMinutes: 360, leadTimeMinutes: 2 * 1440, bufferBeforeMinutes: 30, bufferAfterMinutes: 30,
    hours: [{ days: [2, 3, 4, 5, 6], open: '12:00', close: '24:30' }],
    images: ['Dining room with dark timber and pendant lights', 'Plated dish served at a dinner', 'Bar with Edison bulbs and shelves', 'Mezzanine stair above the dining room'],
    spaces: [
      { name: 'Main dining room', setting: 'INDOOR', areaSqm: 160, ceilingHeightM: 4, banquet: 70, cocktail: 90 },
      { name: 'Mezzanine', setting: 'INDOOR', areaSqm: 50, banquet: 24, cocktail: 30 },
    ],
    rules: [{ label: 'Dinner service', days: [4, 5, 6], from: '19:00', to: '23:00', rateBasisPoints: 13_000 }],
    fees: [{ label: 'Service', basisPoints: 1200 }],
    reviews: [
      { author: 'Élise D.', rating: 5, title: 'Magic dinner', body: 'The tasting menu was extraordinary.', eventType: 'PRIVATE_DINNER' },
      { author: 'Tom H.', rating: 4, title: 'Cosy and lively', body: 'Perfect for 40; the mezzanine is a lovely surprise.', eventType: 'BIRTHDAY' },
    ],
  },
  {
    slug: 'the-foundry-hall',
    name: 'The Foundry Hall',
    tagline: 'Converted ironworks with a rooftop canopy in Brooklyn',
    description:
      'Exposed brick, steel trusses and a sky-lit rooftop canopy. A flexible industrial loft for launches, conferences and long-table dinners.',
    category: 'LOFT', setting: 'INDOOR_OUTDOOR', featured: false,
    address: '58 Water Street', city: 'New York', region: 'New York', country: 'United States', timezone: 'America/New_York', currency: 'USD',
    hourlyRateMinor: 60_000, taxBasisPoints: 888, depositBasisPoints: 2500, maxCapacity: 350,
    eventTypes: ['PRODUCT_LAUNCH', 'CORPORATE', 'CONFERENCE', 'BIRTHDAY', 'GALA'],
    facilities: ['Rooftop canopy', 'Full AV and LED wall', 'Freight elevator', 'Bar', 'Green room'],
    accessibility: ['Step-free entrance', 'Lift to rooftop', 'Accessible restrooms'],
    parking: { available: true, spaces: 30, details: 'Paid lot opposite; loading bay on Water Street.' },
    bookingConditions: ['Certificate of insurance from vendors', 'Load-out by 02:00', 'Security staff for over 200 guests'],
    cancellationPolicy: 'Deposit refundable up to 45 days before the event.',
    slotStepMinutes: 30, minDurationMinutes: 180, maxDurationMinutes: 720, leadTimeMinutes: 3 * 1440, bufferBeforeMinutes: 120, bufferAfterMinutes: 90,
    hours: [{ days: ALL, open: '08:00', close: '26:00' }],
    images: ['Industrial loft hall with mezzanine and dining tables', 'Bar with chalkboard menu', 'Rooftop canopy dressed for a banquet'],
    spaces: [
      { name: 'Main Hall', setting: 'INDOOR', areaSqm: 650, lengthM: 36, widthM: 18, ceilingHeightM: 8, standing: 350, banquet: 240, theatre: 320, classroom: 180 },
      { name: 'Rooftop Canopy', setting: 'OUTDOOR', areaSqm: 300, standing: 150, banquet: 110 },
    ],
    rules: [
      { label: 'Weekday daytime', days: [1, 2, 3, 4, 5], from: '08:00', to: '17:00', rateBasisPoints: 9000 },
      { label: 'Friday & Saturday night', days: WEEKEND, from: '19:00', to: '24:00', rateBasisPoints: 13_000 },
      { label: 'Friday & Saturday night', days: [6, 0], from: '00:00', to: '02:00', rateBasisPoints: 13_000 },
    ],
    fees: [{ label: 'Production technician', fixedMinor: 40_000 }, { label: 'Security', basisPoints: 500 }],
    reviews: [
      { author: 'Nia O.', rating: 5, title: 'Launch perfection', body: 'The LED wall and rooftop reception were a hit.', eventType: 'PRODUCT_LAUNCH' },
      { author: 'Sam K.', rating: 4, title: 'Great space', body: 'Industrial and flexible; book the freight elevator time early.', eventType: 'CONFERENCE' },
    ],
  },
  {
    slug: 'cedar-house',
    name: 'Cedar House',
    tagline: 'A contemporary retreat under old oaks in Sonoma',
    description:
      'A glass-and-timber house on a quiet acre of lawn, with an open lounge, chef’s kitchen and garden terraces. Suited to intimate weddings and leadership retreats.',
    category: 'VILLA', setting: 'INDOOR_OUTDOOR', featured: false,
    address: '410 Arnold Drive', city: 'Sonoma', region: 'California', country: 'United States', timezone: 'America/Los_Angeles', currency: 'USD',
    hourlyRateMinor: 30_000, taxBasisPoints: 850, depositBasisPoints: 3000, maxCapacity: 80,
    eventTypes: ['WEDDING', 'CORPORATE', 'PRIVATE_DINNER', 'BIRTHDAY'],
    facilities: ['Lawn', 'Chef’s kitchen', 'Fire pit', 'Lounge', 'EV charging'],
    accessibility: ['Step-free ground floor', 'Accessible restroom'],
    parking: { available: true, spaces: 20, details: 'On-site gravel lot.' },
    bookingConditions: ['Amplified music outdoors until 22:00', 'Maximum 80 guests', 'Caterer must be licensed'],
    cancellationPolicy: 'Deposit refundable up to 30 days before the event.',
    slotStepMinutes: 30, minDurationMinutes: 180, maxDurationMinutes: 600, leadTimeMinutes: 2 * 1440, bufferBeforeMinutes: 60, bufferAfterMinutes: 60,
    hours: [{ days: ALL, open: '09:00', close: '23:00' }],
    images: ['Timber and glass house under an oak tree at dusk', 'Bright lounge with sofas and fireplace', 'Lawn beside the house'],
    spaces: [
      { name: 'Garden Lawn', setting: 'OUTDOOR', areaSqm: 600, standing: 120, banquet: 80, theatre: 100 },
      { name: 'Great Room', setting: 'INDOOR', areaSqm: 110, ceilingHeightM: 5, banquet: 36, classroom: 24, cocktail: 60 },
    ],
    rules: [],
    fees: [{ label: 'Cleaning', fixedMinor: 25_000 }],
    reviews: [{ author: 'Rachel F.', rating: 5, title: 'Calm and beautiful', body: 'Our team offsite felt like a retreat, not a meeting.', eventType: 'CORPORATE' }],
  },
  {
    slug: 'lumiere-hotel',
    name: 'Lumière Hotel',
    tagline: 'Palm-lined pool courtyards and a grand terrace in Marrakech',
    description:
      'A landmark hotel with reflecting pools, palm courtyards and a ballroom terrace. Full-service events with accommodation for guests.',
    category: 'HOTEL', setting: 'INDOOR_OUTDOOR', featured: true,
    address: 'Avenue Mohammed VI', city: 'Marrakech', region: 'Marrakech-Safi', country: 'Morocco', timezone: 'Africa/Casablanca', currency: 'EUR',
    hourlyRateMinor: 80_000, taxBasisPoints: 1000, depositBasisPoints: 3000, maxCapacity: 500,
    eventTypes: ['WEDDING', 'GALA', 'CONFERENCE', 'CORPORATE', 'CELEBRATION'],
    facilities: ['Reflecting pools', 'Ballroom terrace', 'Guest rooms', 'Business centre', 'Spa'],
    accessibility: ['Lifts to all floors', 'Accessible rooms', 'Step-free courtyards'],
    parking: { available: true, spaces: 200, details: 'Underground garage and valet.' },
    bookingConditions: ['In-house catering', 'Fireworks with permit only', 'Music indoors after 23:00'],
    cancellationPolicy: 'Deposit refundable up to 90 days before the event.',
    slotStepMinutes: 30, minDurationMinutes: 180, maxDurationMinutes: 720, leadTimeMinutes: 7 * 1440, bufferBeforeMinutes: 120, bufferAfterMinutes: 120,
    hours: [{ days: ALL, open: '08:00', close: '25:00' }],
    images: ['Hotel pool courtyard lit at dusk', 'Palm-lined reflecting pool at sunset', 'Hotel tower above tropical gardens and pool'],
    spaces: [
      { name: 'Palm Courtyard', setting: 'OUTDOOR', areaSqm: 1200, standing: 600, banquet: 500, theatre: 550 },
      { name: 'Atlas Ballroom', setting: 'INDOOR', areaSqm: 700, ceilingHeightM: 7, banquet: 420, theatre: 600, classroom: 300 },
    ],
    rules: [
      { label: 'Evening', days: ALL, from: '18:00', to: '24:00', rateBasisPoints: 12_000 },
      { label: 'Evening', days: ALL, from: '00:00', to: '01:00', rateBasisPoints: 12_000 },
    ],
    fees: [{ label: 'Event coordination', fixedMinor: 50_000 }, { label: 'Service charge', basisPoints: 1000 }],
    reviews: [
      { author: 'Yasmine B.', rating: 5, title: 'Unmatched', body: 'Courtyard dinner under lanterns was breathtaking.', eventType: 'WEDDING' },
      { author: 'David C.', rating: 4, title: 'Well run', body: 'Excellent conference facilities and rooms.', eventType: 'CONFERENCE' },
    ],
  },
  {
    slug: 'alpine-lake-pavilion',
    name: 'Horizon Pavilion',
    tagline: 'Timber decks between mountains and sea in Phuket',
    description:
      'An open-air pavilion with timber decks, an infinity pool and an overwater sala. Unhurried ceremonies and sundowner receptions with mountain and ocean views.',
    category: 'WATERFRONT', setting: 'OUTDOOR', featured: false,
    address: 'Kamala Beach Road', city: 'Phuket', region: 'Phuket', country: 'Thailand', timezone: 'Asia/Bangkok', currency: 'USD',
    hourlyRateMinor: 42_000, taxBasisPoints: 700, depositBasisPoints: 3000, maxCapacity: 150,
    eventTypes: ['WEDDING', 'CELEBRATION', 'PRIVATE_DINNER'],
    facilities: ['Timber deck', 'Infinity pool', 'Overwater sala', 'Sound system'],
    accessibility: ['Ramp to main deck', 'Overwater sala by steps only'],
    parking: { available: true, spaces: 40, details: 'Resort parking; golf-cart transfers.' },
    bookingConditions: ['Weather back-up in the clubhouse', 'Music to end by 23:00'],
    cancellationPolicy: 'Deposit refundable up to 60 days before the event.',
    slotStepMinutes: 30, minDurationMinutes: 180, maxDurationMinutes: 600, leadTimeMinutes: 5 * 1440, bufferBeforeMinutes: 60, bufferAfterMinutes: 60,
    hours: [{ days: ALL, open: '07:00', close: '23:30' }],
    images: ['Timber deck with mountain view at sunrise', 'Infinity pool deck shaded by palms', 'Overwater sala on a turquoise lagoon'],
    spaces: [{ name: 'Sunrise Deck', setting: 'OUTDOOR', areaSqm: 500, standing: 200, banquet: 150, theatre: 180 }],
    rules: [{ label: 'Golden hour', days: ALL, from: '17:00', to: '19:30', rateBasisPoints: 12_000 }],
    fees: [{ label: 'Deck styling', fixedMinor: 20_000 }],
    reviews: [{ author: 'Anan S.', rating: 5, title: 'Views for days', body: 'Ceremony at sunrise was magical.', eventType: 'WEDDING' }],
  },
];
