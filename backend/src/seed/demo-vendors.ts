/**
 * Demonstration vendor catalogue for local development.
 *
 * Photos are real and self-hosted under frontend/public/vendors/<slug>/: vendor photos are from Unsplash
 * (Unsplash License); vehicle galleries under options/<option>/ are from Wikimedia Commons (CC BY,
 * CC BY-SA or CC0; each photo carries its author and licence, see frontend/public/vendors/CREDITS.md). Everything
 * else is SIMULATED and flagged `isDemo`: the businesses are fictional, and their prices (illustrative
 * ETB figures), reviews and availability are invented for demonstration. No real vendor's prices are
 * represented. Demo vendors are never marked as verified.
 */
type Category =
  | 'FOOD_CATERING'
  | 'TRANSPORTATION'
  | 'DECORATION_SETUP'
  | 'PHOTOGRAPHY_MEDIA'
  | 'RENTALS_EQUIPMENT'
  | 'ACCOMMODATION'
  | 'ENTERTAINMENT'
  | 'ACTIVITIES_EXPERIENCES'
  | 'OTHER_SERVICES';
type Model = 'GUEST_TIERS' | 'VEHICLE_HIRE' | 'PACKAGE_TIERS' | 'ITEM_RENTAL' | 'TIME_BASED' | 'ROOM_NIGHTS' | 'PER_PERSON';
type Unit = 'PER_EVENT' | 'PER_PERSON' | 'PER_HOUR' | 'PER_DAY' | 'PER_ITEM' | 'PER_ITEM_PER_DAY' | 'PER_TRIP' | 'PER_ROOM_PER_NIGHT';
type ExtraUnit = 'PER_EVENT' | 'PER_PERSON' | 'PER_HOUR' | 'PER_ITEM';
type EventType = 'WEDDING' | 'CORPORATE' | 'BIRTHDAY' | 'GALA' | 'CONFERENCE' | 'PRIVATE_DINNER' | 'PRODUCT_LAUNCH' | 'CELEBRATION';

export interface DemoPackage {
  name: string;
  description?: string;
  priceMinor: number;
  unit: Unit;
  capacity?: number;
  min?: number;
  max?: number;
  includes: string[];
}

export interface DemoExtra {
  name: string;
  description?: string;
  priceMinor: number;
  unit: ExtraUnit;
  max?: number;
}

/** A photo of one option, stored at /vendors/<vendor>/options/<option>/<n>.jpg in gallery order. */
export interface DemoOptionPhoto {
  alt: string;
  /** "Photo: <author>, <licence>, via Wikimedia Commons". */
  credit: string;
}

/** One option a vendor offers: a vehicle, a menu, a package, a room type, an equipment item… */
export interface DemoService {
  /** URL slug; defaults to the name in kebab case. */
  slug?: string;
  name: string;
  /** Model, edition or short qualifier. */
  subtitle?: string;
  description: string;
  pricingModel: Model;
  /** Seats, guests or people served at most. */
  capacity?: number;
  features?: string[];
  /** Photos from the vendor's own set (1-based indexes), cover first… */
  photos?: number[];
  /** …or the option's own gallery. */
  gallery?: DemoOptionPhoto[];
  specs: [label: string, value: string][];
  packages: DemoPackage[];
  extras?: DemoExtra[];
}

export interface DemoVendor {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  category: Category;
  featured: boolean;
  /** Ethiopia, Africa/Addis_Ababa and ETB when left out. */
  country?: string;
  timezone?: string;
  currency?: string;
  city: string;
  region: string;
  serviceAreas: string[];
  tags: string[];
  features: string[];
  policies: string[];
  cancellationPolicy: string;
  maxCapacity: number | null;
  workingDays: number[];
  leadTimeDays: number;
  /** Whose photos it shows, and which of them in what order; its own, in order, when left out. */
  photosFrom?: string;
  photoNumbers?: number[];
  /** Alt text for /vendors/<slug>/1.jpg, 2.jpg, … in order. */
  images: string[];
  services: DemoService[];
  reviews: { author: string; rating: number; title: string; body: string; eventType?: EventType }[];
}

export const optionSlug = (s: Pick<DemoService, 'slug' | 'name'>): string =>
  s.slug ??
  s.name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** The n-th photo of a listing (1-based). */
export const vendorPhoto = (v: DemoVendor, n: number): string => `/vendors/${v.photosFrom ?? v.slug}/${v.photoNumbers?.[n - 1] ?? n}.jpg`;
/** The n-th photo of an option with a gallery of its own. */
export const optionPhoto = (v: DemoVendor, s: Pick<DemoService, 'slug' | 'name'>, n: number): string => `/vendors/${v.photosFrom ?? v.slug}/options/${optionSlug(s)}/${n}.jpg`;

const commons = (author: string, licence: string) => `Photo: ${author}, ${licence}, via Wikimedia Commons`;

/** Whole birr → minor units (santim). */
const etb = (birr: number) => birr * 100;
const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6];
const MON_SAT = [1, 2, 3, 4, 5, 6];
const DEPOSIT = 'A 30 % deposit confirms the booking; the balance is due a week before the event.';

export const DEMO_VENDORS: DemoVendor[] = [
  // ── Food & Catering ────────────────────────────────────────────────────────────────────────
  {
    slug: 'saba-table-catering',
    name: 'Saba Table Catering',
    tagline: 'Generous Ethiopian and international feasts for the whole family',
    description:
      'Saba Table cooks for weddings, engagements and family celebrations, from fifty guests to six hundred. Menus pair slow-simmered wots and fresh injera with international mains, and every menu has a fasting version at the same price. A captain runs your service from the first plate to the last coffee.',
    category: 'FOOD_CATERING',
    featured: true,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Bishoftu', 'Adama', 'Sebeta'],
    tags: ['cuisine:ethiopian', 'cuisine:international', 'service:buffet', 'service:family-style', 'dietary:fasting', 'dietary:vegetarian', 'dietary:halal'],
    features: ['Fasting menus at no extra cost', 'Tasting for two before you book', 'Own crockery, chafing dishes and linen', 'One server for every 25 guests'],
    policies: [DEPOSIT, 'Final guest numbers are due 10 days before the event.', 'Venue kitchen access is needed 4 hours before service.'],
    cancellationPolicy: 'Full refund up to 30 days before the event; 50 % up to 14 days; no refund after that.',
    maxCapacity: 600,
    workingDays: ALL_WEEK,
    leadTimeDays: 14,
    images: [
      'Chafing dishes of hot buffet food lined up at an event',
      'A long salad bar of fresh vegetables, grains and dressings',
      'Shared platters on a sunlit outdoor feast table',
      'A grazing platter of figs, olives, cheese and cured meat',
      'Grilled skewers and bread served on a wooden board',
    ],
    services: [
      {
        name: 'Wedding & celebration feast',
        description: 'A full buffet of four mains, six sides and two desserts, served hot by our own staff.',
        pricingModel: 'GUEST_TIERS',
        photos: [1],
        specs: [
          ['Service style', 'Buffet with a carving station'],
          ['Menu', 'Ethiopian and international, chosen at your tasting'],
          ['Fasting menu', 'Available at the same price'],
          ['Staff', 'One server per 25 guests'],
        ],
        packages: [
          { name: '50 guests', priceMinor: etb(35_000), unit: 'PER_EVENT', capacity: 50, includes: ['Buffet of 4 mains, 6 sides and 2 desserts', 'Chafing dishes, crockery and cutlery', 'Service staff for 5 hours', 'Setup and clean-down'] },
          { name: '100 guests', priceMinor: etb(65_000), unit: 'PER_EVENT', capacity: 100, includes: ['Buffet of 4 mains, 6 sides and 2 desserts', 'Chafing dishes, crockery and cutlery', 'Service staff for 5 hours', 'Setup and clean-down'] },
          { name: '200 guests', priceMinor: etb(120_000), unit: 'PER_EVENT', capacity: 200, includes: ['Buffet of 4 mains, 6 sides and 2 desserts', 'Carving station', 'Chafing dishes, crockery and cutlery', 'Service staff for 6 hours', 'Dedicated event captain'] },
          { name: '400 guests', priceMinor: etb(225_000), unit: 'PER_EVENT', capacity: 400, includes: ['Buffet of 5 mains, 8 sides and 3 desserts', 'Two carving stations', 'Chafing dishes, crockery and cutlery', 'Service staff for 6 hours', 'Dedicated event captain'] },
        ],
        extras: [
          { name: 'Additional guest', description: 'Beyond the package size', priceMinor: etb(600), unit: 'PER_PERSON', max: 150 },
          { name: 'Traditional coffee ceremony', priceMinor: etb(6_500), unit: 'PER_EVENT' },
          { name: 'Live tibs and injera station', priceMinor: etb(18_000), unit: 'PER_EVENT' },
          { name: 'Extra service hour', priceMinor: etb(3_500), unit: 'PER_HOUR', max: 5 },
        ],
      },
      {
        name: 'Canapé & grazing reception',
        description: 'Passed canapés and a grazing table for cocktail hours, launches and engagements.',
        pricingModel: 'GUEST_TIERS',
        photos: [4],
        specs: [
          ['Canapés', 'Eight per guest, hot and cold'],
          ['Duration', 'Up to 3 hours'],
        ],
        packages: [
          { name: '50 guests', priceMinor: etb(22_000), unit: 'PER_EVENT', capacity: 50, includes: ['Eight canapés per guest', 'Grazing table centrepiece', 'Waiting staff for 3 hours'] },
          { name: '100 guests', priceMinor: etb(40_000), unit: 'PER_EVENT', capacity: 100, includes: ['Eight canapés per guest', 'Grazing table centrepiece', 'Waiting staff for 3 hours'] },
          { name: '150 guests', priceMinor: etb(57_000), unit: 'PER_EVENT', capacity: 150, includes: ['Eight canapés per guest', 'Two grazing tables', 'Waiting staff for 3 hours'] },
        ],
        extras: [{ name: 'Mocktail bar', priceMinor: etb(250), unit: 'PER_PERSON', max: 300 }],
      },
    ],
    reviews: [
      { author: 'Hanna T.', rating: 5, title: 'Everyone asked for the doro wot recipe', body: 'Three hundred guests and the food stayed hot until the very end. The fasting table was just as generous as the rest.', eventType: 'WEDDING' },
      { author: 'Dawit M.', rating: 5, title: 'Calm, organised captain', body: 'Our captain handled a late venue change without fuss. Clean-down was finished before the band packed up.', eventType: 'CELEBRATION' },
      { author: 'Liya K.', rating: 4, title: 'Beautiful grazing table', body: 'Lovely presentation and very fresh. We ran short of the hot canapés in the last half hour.', eventType: 'PRODUCT_LAUNCH' },
    ],
  },
  {
    slug: 'ember-and-salt-kitchen',
    name: 'Ember & Salt Kitchen',
    tagline: 'Chef-led plated dinners and live-fire grills',
    description:
      'A small brigade of chefs who cook in front of your guests. Choose a plated dinner of three or five courses, or a live-fire grill where meats and vegetables come straight off the coals. Menus change with the season and are built around one tasting with you.',
    category: 'FOOD_CATERING',
    featured: false,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Bishoftu'],
    tags: ['cuisine:grill', 'cuisine:mediterranean', 'cuisine:international', 'service:plated', 'service:live-station', 'dietary:gluten-free', 'dietary:vegetarian'],
    features: ['Menu tasting for two included', 'Chefs cook on site', 'Gluten-free and vegetarian menus', 'Fine crockery and glassware'],
    policies: [DEPOSIT, 'Plated dinners need the final menu choices 7 days ahead.'],
    cancellationPolicy: 'Full refund up to 21 days before the event; no refund after that.',
    maxCapacity: 250,
    workingDays: [0, 2, 3, 4, 5, 6],
    leadTimeDays: 10,
    images: [
      'A chef plating dishes under warm copper lamps',
      'A chef cooking over a flaming stove in a professional kitchen',
      'Sliced steak with herbed fries',
      'Plated seafood and grilled fish on dark platters',
      'A slow-cooked vegetable stew in a patterned bowl',
    ],
    services: [
      {
        name: "Chef's plated dinner",
        description: 'Seated dinners with plated service, from twenty to two hundred and fifty guests.',
        pricingModel: 'PER_PERSON',
        photos: [1],
        specs: [
          ['Courses', 'Three or five'],
          ['Service', 'Plated, one waiter per 12 guests'],
        ],
        packages: [
          { name: 'Three-course menu', priceMinor: etb(1_450), unit: 'PER_PERSON', min: 20, max: 250, includes: ['Menu tasting for two', 'Chef and kitchen brigade', 'Plated service', 'Fine crockery and glassware'] },
          { name: 'Five-course tasting menu', priceMinor: etb(2_600), unit: 'PER_PERSON', min: 20, max: 120, includes: ['Menu tasting for two', 'Chef and kitchen brigade', 'Plated service', 'Bread course and petits fours'] },
        ],
        extras: [
          { name: 'Wine pairing service', priceMinor: etb(650), unit: 'PER_PERSON', max: 250 },
          { name: 'Late-night snack', priceMinor: etb(300), unit: 'PER_PERSON', max: 250 },
        ],
      },
      {
        name: 'Live-fire grill station',
        description: 'Two grill chefs, a choice of three meats or vegetables, salads and breads.',
        pricingModel: 'GUEST_TIERS',
        photos: [2],
        specs: [
          ['Chefs', 'Two on site'],
          ['Duration', 'Up to 4 hours of service'],
        ],
        packages: [
          { name: '60 guests', priceMinor: etb(48_000), unit: 'PER_EVENT', capacity: 60, includes: ['Two grill chefs on site', 'Choice of 3 meats or vegetables', 'Seasonal salads and breads'] },
          { name: '120 guests', priceMinor: etb(88_000), unit: 'PER_EVENT', capacity: 120, includes: ['Two grill chefs on site', 'Choice of 3 meats or vegetables', 'Seasonal salads and breads'] },
          { name: '200 guests', priceMinor: etb(140_000), unit: 'PER_EVENT', capacity: 200, includes: ['Three grill chefs on site', 'Choice of 4 meats or vegetables', 'Seasonal salads and breads', 'Dessert station'] },
        ],
      },
    ],
    reviews: [
      { author: 'Samuel A.', rating: 5, title: 'Restaurant quality at home', body: 'Five courses for forty guests in our garden, every plate hot and beautiful.', eventType: 'PRIVATE_DINNER' },
      { author: 'Meron G.', rating: 4, title: 'Great grill, long queue', body: 'The food was the highlight of the night. We would book a third chef next time.', eventType: 'CORPORATE' },
    ],
  },
  {
    slug: 'petal-and-crumb-patisserie',
    name: 'Petal & Crumb Patisserie',
    tagline: 'Wedding cakes and dessert tables, finished with flowers',
    description:
      'Tiered cakes, cupcakes and dessert tables baked to order. Every cake starts with a tasting box of three flavours, and is finished with fresh or sugar flowers to match your colours. Vegan and gluten-free bakes are made in a separate batch.',
    category: 'FOOD_CATERING',
    featured: false,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Bishoftu', 'Adama'],
    tags: ['cuisine:pastry', 'service:dessert-table', 'dietary:vegan', 'dietary:gluten-free'],
    features: ['Tasting box of three flavours', 'Fresh or sugar flowers', 'Vegan and gluten-free bakes', 'Delivered and set up'],
    policies: ['A 50 % deposit confirms the order.', 'Designs are fixed 14 days before the event.'],
    cancellationPolicy: 'Deposit refunded up to 30 days before the event.',
    maxCapacity: 400,
    workingDays: MON_SAT,
    leadTimeDays: 21,
    images: [
      'A three-tier white wedding cake decorated with fresh roses',
      'A cream cake crowned with blackberries and lilac flowers',
      'A lilac buttercream cake with sugar flowers',
      'Cupcakes topped with cream and strawberries',
      'Panna cotta jars with fresh strawberries',
    ],
    services: [
      {
        name: 'Celebration cakes',
        description: 'Tiered cakes in your choice of flavours and finish.',
        pricingModel: 'PACKAGE_TIERS',
        photos: [1],
        specs: [
          ['Flavours', 'Vanilla bean, chocolate, red velvet, lemon, carrot and more'],
          ['Finish', 'Buttercream or fondant, fresh or sugar flowers'],
        ],
        packages: [
          { name: 'Two tiers · serves 60', priceMinor: etb(14_000), unit: 'PER_EVENT', capacity: 60, includes: ['Tasting box of three flavours', 'Fresh-flower or sugar-flower finish', 'Delivery and setup'] },
          { name: 'Three tiers · serves 120', priceMinor: etb(24_000), unit: 'PER_EVENT', capacity: 120, includes: ['Tasting box of three flavours', 'Fresh-flower or sugar-flower finish', 'Delivery and setup', 'Cake stand and knife'] },
          { name: 'Four tiers · serves 200', priceMinor: etb(36_000), unit: 'PER_EVENT', capacity: 200, includes: ['Tasting box of three flavours', 'Fresh-flower or sugar-flower finish', 'Delivery and setup', 'Cake stand and knife'] },
        ],
        extras: [
          { name: 'Different flavour per tier', priceMinor: etb(1_800), unit: 'PER_ITEM', max: 4 },
          { name: 'Matching cupcakes (dozen)', priceMinor: etb(1_500), unit: 'PER_ITEM', max: 20 },
        ],
      },
      {
        name: 'Dessert table',
        description: 'A styled table of six kinds of petits fours, served for two hours.',
        pricingModel: 'GUEST_TIERS',
        photos: [4],
        specs: [['Selection', 'Six kinds of petits fours']],
        packages: [
          { name: '50 guests', priceMinor: etb(18_000), unit: 'PER_EVENT', capacity: 50, includes: ['Six kinds of petits fours', 'Styled stands and signage', 'Two hours of attended service'] },
          { name: '100 guests', priceMinor: etb(32_000), unit: 'PER_EVENT', capacity: 100, includes: ['Six kinds of petits fours', 'Styled stands and signage', 'Two hours of attended service'] },
          { name: '200 guests', priceMinor: etb(58_000), unit: 'PER_EVENT', capacity: 200, includes: ['Eight kinds of petits fours', 'Styled stands and signage', 'Two hours of attended service'] },
        ],
      },
    ],
    reviews: [
      { author: 'Bethlehem A.', rating: 5, title: 'The prettiest cake', body: 'Exactly the blush roses we showed them, and the lemon tier disappeared first.', eventType: 'WEDDING' },
      { author: 'Yonas B.', rating: 5, title: 'Vegan and nobody noticed', body: 'Half our family is vegan; the whole dessert table was and everyone loved it.', eventType: 'BIRTHDAY' },
    ],
  },

  // ── Transportation ─────────────────────────────────────────────────────────────────────────
  {
    slug: 'meridian-chauffeurs',
    name: 'Meridian Chauffeurs',
    tagline: 'Wedding cars and chauffeured luxury, hired by the day',
    description:
      'A small fleet of luxury cars with uniformed chauffeurs: a Rolls-Royce for the ceremony, an S-Class for VIP guests and a seven-seat V-Class for the bridal party. Hire a car for the day, for the ceremony or for an airport transfer; ribbons and flowers come on request.',
    category: 'TRANSPORTATION',
    featured: true,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Bishoftu', 'Adama'],
    tags: ['vehicle:luxury', 'service:wedding-car', 'service:chauffeur', 'service:airport-transfer'],
    features: ['Uniformed chauffeurs', 'Ribbon and floral dressing included', 'Flight tracking on transfers', 'Chilled water on board'],
    policies: [DEPOSIT, 'Waiting time beyond what the package includes is agreed with the chauffeur on the day.'],
    cancellationPolicy: 'Full refund up to 7 days before; 50 % up to 48 hours before.',
    maxCapacity: 7,
    workingDays: ALL_WEEK,
    leadTimeDays: 3,
    images: [
      'A white luxury coupé parked beneath palm trees',
      'A grey sports coupé on an open road',
      'A black sports saloon driving on a highway',
      'A black saloon car in dramatic studio light',
    ],
    services: [
      {
        name: 'Rolls-Royce Wraith',
        subtitle: 'Grand tourer coupé',
        description:
          'The signature wedding car: a long, quiet coupé with rear-hinged coach doors that open wide for a gown. Dressed with ribbons and flowers in your colours and driven by a uniformed chauffeur.',
        pricingModel: 'VEHICLE_HIRE',
        capacity: 3,
        features: ['Rear-hinged coach doors', 'Ribbon and floral dressing included', 'Uniformed chauffeur', 'Chilled water on board'],
        gallery: [
          { alt: 'A black Rolls-Royce Wraith coupé seen from the front three-quarter', credit: commons('Mr.choppers', 'CC BY-SA 3.0') },
          { alt: 'The black Rolls-Royce Wraith from the rear, showing its fastback roofline', credit: commons('Mr.choppers', 'CC BY-SA 3.0') },
          { alt: 'A white Rolls-Royce Wraith dressed with a ribbon outside a wedding', credit: commons('Bewahrerderwerte', 'CC BY-SA 4.0') },
          { alt: 'Cream leather and wood dashboard inside a Rolls-Royce Wraith', credit: commons('Norbert Aepli', 'CC BY 3.0') },
        ],
        specs: [
          ['Passengers', '3 plus chauffeur'],
          ['Luggage', '2 medium suitcases'],
          ['Doors', '2 rear-hinged coach doors'],
          ['Seats', 'Leather, four seats'],
        ],
        packages: [
          { name: 'Ceremony · up to 3 hours', priceMinor: etb(18_000), unit: 'PER_EVENT', capacity: 3, includes: ['Uniformed chauffeur', 'Ribbon and floral dressing', 'Chilled water on board', 'Up to 3 hours and 60 km'] },
          { name: 'Full day · up to 8 hours', priceMinor: etb(38_000), unit: 'PER_EVENT', capacity: 3, includes: ['Uniformed chauffeur', 'Ribbon and floral dressing', 'Chilled water on board', 'Up to 8 hours and 150 km'] },
        ],
        extras: [
          { name: 'Extra hour', priceMinor: etb(4_500), unit: 'PER_HOUR', max: 4 },
          { name: 'Decorated escort car', priceMinor: etb(12_000), unit: 'PER_ITEM', max: 3 },
        ],
      },
      {
        name: 'Mercedes-Benz S-Class',
        subtitle: 'Long-wheelbase executive saloon',
        description:
          'A discreet black saloon for VIP guests, parents of the couple or a speaker between hotel and venue. Reclining rear seats, privacy glass and a chauffeur who knows the city.',
        pricingModel: 'VEHICLE_HIRE',
        capacity: 3,
        features: ['Reclining rear seats', 'Four-zone air conditioning', 'Privacy glass', 'Wi-Fi on board'],
        gallery: [
          { alt: 'A black Mercedes-Benz S-Class saloon parked under trees', credit: commons('Benespit', 'CC BY-SA 4.0') },
          { alt: 'The black Mercedes-Benz S-Class from the rear three-quarter', credit: commons('Benespit', 'CC BY-SA 4.0') },
          { alt: 'A black Mercedes-Benz S-Class waiting outside a hotel entrance', credit: commons('Jason Lawrence', 'CC BY 4.0') },
          { alt: 'A black Mercedes-Benz S-Class front-on in a city garage entrance', credit: commons('Jason Lawrence', 'CC BY 4.0') },
        ],
        specs: [
          ['Passengers', '3 plus chauffeur'],
          ['Luggage', '3 large suitcases'],
          ['Doors', '4 doors'],
          ['Seats', 'Leather, reclining in the rear'],
        ],
        packages: [
          { name: 'By the hour', priceMinor: etb(2_800), unit: 'PER_HOUR', capacity: 3, min: 3, max: 12, includes: ['Professional chauffeur', 'Fuel within Addis Ababa', 'Wi-Fi on board'] },
          { name: 'Airport transfer', priceMinor: etb(3_200), unit: 'PER_TRIP', capacity: 3, max: 10, includes: ['Meet and greet in arrivals', 'Flight tracking', 'One hour of free waiting'] },
          { name: 'Wedding day · up to 6 hours', priceMinor: etb(15_000), unit: 'PER_EVENT', capacity: 3, includes: ['Uniformed chauffeur', 'Ribbon dressing', 'Up to 6 hours and 100 km'] },
        ],
        extras: [{ name: 'Floral dressing', priceMinor: etb(2_500), unit: 'PER_EVENT' }],
      },
      {
        name: 'Mercedes-Benz V-Class',
        subtitle: 'Seven-seat luxury people carrier',
        description:
          'Room for the whole bridal party or a family arriving from abroad, with two sliding doors, a rear lounge facing a table and space for luggage behind.',
        pricingModel: 'VEHICLE_HIRE',
        capacity: 7,
        features: ['Two sliding side doors', 'Rear lounge with table', 'Luggage space behind the last row', 'Child seats on request'],
        gallery: [
          { alt: 'A black Mercedes-Benz V-Class with its sliding door open', credit: commons('Autobilder Gratis', 'CC BY 2.0') },
          { alt: 'A black Mercedes-Benz V-Class driving through a city street', credit: commons('Dinkun Chen', 'CC BY-SA 4.0') },
          { alt: 'Leather captain seats facing each other inside a Mercedes-Benz V-Class', credit: commons('Travelarz', 'CC BY-SA 4.0') },
        ],
        specs: [
          ['Passengers', '7 plus chauffeur'],
          ['Luggage', '5 large suitcases'],
          ['Doors', '2 sliding side doors'],
          ['Seats', 'Leather, rear lounge facing a table'],
        ],
        packages: [
          { name: 'By the hour', priceMinor: etb(3_600), unit: 'PER_HOUR', capacity: 7, min: 3, max: 12, includes: ['Professional chauffeur', 'Fuel within Addis Ababa', 'Bottled water'] },
          { name: 'Airport transfer', priceMinor: etb(4_500), unit: 'PER_TRIP', capacity: 7, max: 10, includes: ['Meet and greet in arrivals', 'Flight tracking', 'Help with luggage'] },
          { name: 'Full day · up to 10 hours', priceMinor: etb(30_000), unit: 'PER_EVENT', capacity: 7, includes: ['Professional chauffeur', 'Up to 10 hours and 150 km', 'Bottled water'] },
        ],
        extras: [{ name: 'Child seat', priceMinor: etb(500), unit: 'PER_ITEM', max: 3 }],
      },
    ],
    reviews: [
      { author: 'Selam W.', rating: 5, title: 'Felt like royalty', body: 'Spotless car, beautiful ribbons, and our chauffeur knew exactly where the photographer wanted us.', eventType: 'WEDDING' },
      { author: 'Michael H.', rating: 4, title: 'Reliable transfers', body: 'Twelve guest pickups across two days, all on time. One car arrived without the water we were promised.', eventType: 'CONFERENCE' },
    ],
  },
  {
    slug: 'highland-coach-lines',
    name: 'Highland Coach Lines',
    tagline: 'Air-conditioned shuttles and coaches for every guest',
    description:
      'Vans, minibuses and full-size coaches that keep your guests moving: shuttle loops between hotel and venue, airport runs, and day trips out of the city. Drivers are vetted and every vehicle is under five years old.',
    category: 'TRANSPORTATION',
    featured: false,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Bishoftu', 'Adama', 'Hawassa', 'Bahir Dar'],
    tags: ['vehicle:coach', 'vehicle:minibus', 'service:guest-shuttle', 'service:road-trip', 'service:airport-transfer'],
    features: ['Vehicles under five years old', 'Air conditioning and luggage space', 'Vetted, experienced drivers', 'On-board host on request'],
    policies: [DEPOSIT, 'Road tolls and parking outside Addis Ababa are included on trips.'],
    cancellationPolicy: 'Full refund up to 14 days before; 50 % up to 3 days before.',
    maxCapacity: 49,
    workingDays: ALL_WEEK,
    leadTimeDays: 7,
    images: [
      'A double-decker coach parked at sunset',
      'A touring coach with its lights on at dusk below mountains',
      'Close-up of a coach front and headlight',
    ],
    services: [
      {
        name: 'Toyota HiAce',
        subtitle: 'Twelve-seat passenger van',
        description: 'A nimble van for small groups: family members between hotel and venue, airport runs, or a bridal party with photographers.',
        pricingModel: 'VEHICLE_HIRE',
        capacity: 12,
        features: ['Air conditioning front and rear', 'Sliding side door', 'Vetted, experienced driver'],
        gallery: [
          { alt: 'A silver Toyota HiAce passenger van from the front three-quarter', credit: commons('User3204', 'CC BY-SA 4.0') },
          { alt: 'The silver Toyota HiAce from the rear, with its tailgate closed', credit: commons('User3204', 'CC BY-SA 4.0') },
          { alt: 'Another silver Toyota HiAce van parked at the kerb', credit: commons('User3204', 'CC BY 4.0') },
        ],
        specs: [
          ['Passengers', '12 plus driver'],
          ['Luggage', '8 suitcases'],
          ['Air conditioning', 'Front and rear'],
          ['Seats', 'Cloth, with three-point belts'],
        ],
        packages: [
          { name: 'Shuttle · half day', priceMinor: etb(9_000), unit: 'PER_EVENT', capacity: 12, includes: ['Driver and fuel within Addis Ababa', 'Up to 5 hours', 'Unlimited loops between two stops'] },
          { name: 'Airport transfer', priceMinor: etb(4_200), unit: 'PER_TRIP', capacity: 12, max: 10, includes: ['Meet and greet', 'Flight tracking', 'Help with luggage'] },
          { name: 'Out-of-town trip', priceMinor: etb(18_000), unit: 'PER_TRIP', capacity: 12, max: 4, includes: ['Driver, fuel and road tolls', 'Up to 300 km round trip', 'Bottled water'] },
        ],
        extras: [{ name: 'Extra hour', priceMinor: etb(2_000), unit: 'PER_HOUR', max: 6 }],
      },
      {
        name: 'Toyota Coaster',
        subtitle: 'Twenty-nine-seat minibus',
        description: 'The workhorse of wedding shuttles: high seats, big windows and an automatic door, looping between hotel and venue all evening.',
        pricingModel: 'VEHICLE_HIRE',
        capacity: 29,
        features: ['Automatic folding door', 'Air conditioning', 'Microphone for an on-board host'],
        gallery: [
          { alt: 'A white Toyota Coaster minibus from the front three-quarter', credit: commons('Rakibul Islam Ontor', 'CC BY-SA 4.0') },
          { alt: 'The white Toyota Coaster minibus from the rear', credit: commons('Rakibul Islam Ontor', 'CC BY-SA 4.0') },
        ],
        specs: [
          ['Passengers', '29 plus driver'],
          ['Luggage', 'Rear rack for about 15 bags'],
          ['Air conditioning', 'Yes'],
          ['Seats', 'High-back, with seat belts'],
        ],
        packages: [
          { name: 'Shuttle · half day', priceMinor: etb(14_000), unit: 'PER_EVENT', capacity: 29, includes: ['Driver and fuel within Addis Ababa', 'Up to 5 hours', 'Unlimited loops between two stops'] },
          { name: 'Shuttle · full day', priceMinor: etb(24_000), unit: 'PER_EVENT', capacity: 29, includes: ['Driver and fuel within Addis Ababa', 'Up to 10 hours', 'Unlimited loops between two stops'] },
          { name: 'Out-of-town trip', priceMinor: etb(26_000), unit: 'PER_TRIP', capacity: 29, max: 4, includes: ['Driver, fuel and road tolls', 'Up to 300 km round trip', 'Bottled water'] },
        ],
        extras: [
          { name: 'Extra hour', priceMinor: etb(3_000), unit: 'PER_HOUR', max: 6 },
          { name: 'Host on board', priceMinor: etb(2_500), unit: 'PER_EVENT' },
        ],
      },
      {
        name: 'Mercedes-Benz Tourismo',
        subtitle: 'Forty-nine-seat touring coach',
        description: 'A full-size coach with reclining seats and an under-floor hold, for moving a whole guest list or a destination-wedding day trip in comfort.',
        pricingModel: 'VEHICLE_HIRE',
        capacity: 49,
        features: ['Reclining seats with footrests', 'On-board toilet', 'Under-floor luggage hold', 'Microphone and screens'],
        gallery: [
          { alt: 'A white Mercedes-Benz Tourismo touring coach in side view', credit: commons('Vauxford', 'CC BY-SA 4.0') },
          { alt: 'A black Mercedes-Benz Tourismo coach turning in a city street', credit: commons('km30192002', 'CC BY 2.0') },
        ],
        specs: [
          ['Passengers', '49 plus driver'],
          ['Luggage', 'Under-floor hold for 49 suitcases'],
          ['Air conditioning', 'Yes'],
          ['Seats', 'Reclining, with footrests'],
        ],
        packages: [
          { name: 'Shuttle · half day', priceMinor: etb(24_000), unit: 'PER_EVENT', capacity: 49, includes: ['Driver and fuel within Addis Ababa', 'Up to 5 hours', 'Unlimited loops between two stops'] },
          { name: 'Shuttle · full day', priceMinor: etb(40_000), unit: 'PER_EVENT', capacity: 49, includes: ['Driver and fuel within Addis Ababa', 'Up to 10 hours', 'Unlimited loops between two stops'] },
          { name: 'Out-of-town trip', priceMinor: etb(42_000), unit: 'PER_TRIP', capacity: 49, max: 4, includes: ['Driver, fuel and road tolls', 'Up to 300 km round trip', 'Bottled water'] },
        ],
        extras: [
          { name: 'Extra hour', priceMinor: etb(3_500), unit: 'PER_HOUR', max: 6 },
          { name: 'Host on board', priceMinor: etb(2_500), unit: 'PER_EVENT' },
        ],
      },
    ],
    reviews: [
      { author: 'Kidus F.', rating: 5, title: 'Smooth day trip', body: 'Fifty-five guests to Bishoftu and back without a single delay.', eventType: 'WEDDING' },
      { author: 'Ruth D.', rating: 4, title: 'Comfortable coaches', body: 'Clean and cool. The second loop ran ten minutes late.', eventType: 'CORPORATE' },
    ],
  },
  {
    slug: 'summit-4x4-hire',
    name: 'Summit 4×4 Hire',
    tagline: 'SUVs with experienced drivers, in town or on the road',
    description:
      'Comfortable SUVs and 4×4s with drivers who know every route out of Addis Ababa. Hire by the day for guests travelling to a destination wedding, or book airport transfers for family arriving from abroad.',
    category: 'TRANSPORTATION',
    featured: false,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Bishoftu', 'Hawassa', 'Bahir Dar', 'Gondar'],
    tags: ['vehicle:suv', 'service:road-trip', 'service:chauffeur', 'service:airport-transfer'],
    features: ['Drivers experienced on long routes', 'Driver meals and lodging included on trips', 'Child seats on request'],
    policies: [DEPOSIT, 'Daily hire includes 200 km; further distance is charged per 100 km.'],
    cancellationPolicy: 'Full refund up to 72 hours before pickup.',
    maxCapacity: 7,
    workingDays: ALL_WEEK,
    leadTimeDays: 2,
    images: [
      'A black luxury SUV parked in front of a garage',
      'A white SUV on a desert road among red rocks',
      'A white SUV by a lake below snowy hills',
      "A driver's hands on the wheel at dusk",
    ],
    services: [
      {
        name: 'Toyota Land Cruiser 300',
        subtitle: 'Seven-seat 4×4',
        description: 'The road-trip favourite: tough enough for any route out of Addis Ababa, with a third row for family and room for bags.',
        pricingModel: 'VEHICLE_HIRE',
        capacity: 6,
        features: ['Full-time four-wheel drive', 'Third-row seats', 'Driver meals and lodging included on trips'],
        gallery: [
          { alt: 'A black Toyota Land Cruiser 300 parked outside a white building', credit: commons('Retired electrician', 'CC0') },
          { alt: 'The black Toyota Land Cruiser 300 in side view', credit: commons('Retired electrician', 'CC0') },
          { alt: 'A black Toyota Land Cruiser 300 from the rear three-quarter', credit: commons('Retired electrician', 'CC0') },
          { alt: 'The dashboard and centre screen of a Toyota Land Cruiser 300', credit: commons('Autosdeprimera', 'CC BY 3.0') },
        ],
        specs: [
          ['Passengers', '6 plus driver'],
          ['Luggage', '3 suitcases, 6 with the third row folded'],
          ['Drive', 'Full-time 4×4'],
          ['Daily distance', '200 km included'],
        ],
        packages: [
          { name: 'Daily hire with driver', priceMinor: etb(8_500), unit: 'PER_DAY', capacity: 6, max: 14, includes: ['Experienced driver', 'Fuel for up to 200 km a day', "Driver's meals and lodging on trips"] },
          { name: 'Airport transfer', priceMinor: etb(3_800), unit: 'PER_TRIP', capacity: 6, max: 10, includes: ['Meet and greet', 'Flight tracking', 'Child seat on request'] },
        ],
        extras: [{ name: 'Additional 100 km', priceMinor: etb(1_800), unit: 'PER_ITEM', max: 10 }],
      },
      {
        name: 'Toyota Land Cruiser Prado',
        subtitle: 'Seven-seat SUV',
        description: 'A comfortable, economical SUV for guests travelling to a destination wedding, with a driver who knows the route.',
        pricingModel: 'VEHICLE_HIRE',
        capacity: 6,
        features: ['Four-wheel drive', 'Third-row seats', 'Rear air conditioning'],
        gallery: [
          { alt: 'A white Toyota Land Cruiser Prado from the front three-quarter', credit: commons('EurovisionNim', 'CC BY-SA 4.0') },
          { alt: 'The white Toyota Land Cruiser Prado from the rear, with its spare wheel', credit: commons('EurovisionNim', 'CC BY-SA 4.0') },
          { alt: 'A white Toyota Land Cruiser Prado parked in front of a stone building', credit: commons('EurovisionNim', 'CC BY-SA 4.0') },
        ],
        specs: [
          ['Passengers', '6 plus driver'],
          ['Luggage', '2 suitcases, 5 with the third row folded'],
          ['Drive', '4×4'],
          ['Daily distance', '200 km included'],
        ],
        packages: [
          { name: 'Daily hire with driver', priceMinor: etb(7_500), unit: 'PER_DAY', capacity: 6, max: 14, includes: ['Experienced driver', 'Fuel for up to 200 km a day', "Driver's meals and lodging on trips"] },
          { name: 'Airport transfer', priceMinor: etb(3_500), unit: 'PER_TRIP', capacity: 6, max: 10, includes: ['Meet and greet', 'Flight tracking', 'Child seat on request'] },
        ],
        extras: [{ name: 'Additional 100 km', priceMinor: etb(1_600), unit: 'PER_ITEM', max: 10 }],
      },
      {
        name: 'Range Rover Autobiography',
        slug: 'range-rover-autobiography-lwb',
        subtitle: 'Long-wheelbase luxury SUV',
        description: 'Limousine comfort with SUV presence: reclining rear seats with extra legroom, ideal as a wedding car on rough roads or for VIP guests.',
        pricingModel: 'VEHICLE_HIRE',
        capacity: 4,
        features: ['Reclining, massaging rear seats', 'Extra rear legroom', 'Air suspension', 'Ribbon dressing on request'],
        gallery: [
          { alt: 'A silver long-wheelbase Range Rover Autobiography from the front three-quarter', credit: commons('Damian B Oh', 'CC BY-SA 4.0') },
          { alt: 'A dark grey Range Rover on a city street', credit: commons('Land Rover MENA', 'CC BY 2.0') },
          { alt: 'The silver Range Rover from the rear three-quarter', credit: commons('Damian B Oh', 'CC BY-SA 4.0') },
          { alt: 'Pale leather rear seats with a centre console inside a Range Rover', credit: commons('Land Rover MENA', 'CC BY 2.0') },
        ],
        specs: [
          ['Passengers', '4 plus driver'],
          ['Luggage', '4 suitcases'],
          ['Drive', '4×4 with air suspension'],
          ['Daily distance', '200 km included'],
        ],
        packages: [
          { name: 'Daily hire with driver', priceMinor: etb(9_500), unit: 'PER_DAY', capacity: 4, max: 14, includes: ['Experienced driver', 'Fuel for up to 200 km a day', "Driver's meals and lodging on trips"] },
          { name: 'Wedding car · up to 6 hours', priceMinor: etb(22_000), unit: 'PER_EVENT', capacity: 4, includes: ['Uniformed driver', 'Ribbon dressing', 'Up to 6 hours and 100 km'] },
          { name: 'Airport transfer', priceMinor: etb(4_800), unit: 'PER_TRIP', capacity: 4, max: 10, includes: ['Meet and greet', 'Flight tracking', 'Bottled water'] },
        ],
        extras: [{ name: 'Additional 100 km', priceMinor: etb(2_000), unit: 'PER_ITEM', max: 10 }],
      },
    ],
    reviews: [
      { author: 'Abel N.', rating: 5, title: 'Safe hands to Bahir Dar', body: 'Our driver was careful, punctual and great company on a long drive.', eventType: 'WEDDING' },
      { author: 'Sara L.', rating: 4, title: 'Good value', body: 'Comfortable cars. The extra-kilometre charge took us by surprise, so read the details.', eventType: 'CELEBRATION' },
    ],
  },

  // ── Decoration & Setup ─────────────────────────────────────────────────────────────────────
  {
    slug: 'lumen-and-linen-events',
    name: 'Lumen & Linen Events',
    tagline: 'Draping, chandeliers and table styling that transform a room',
    description:
      'A design studio that styles receptions and ceremonies from the ceiling down: draping, chandeliers, centrepieces, linen and lighting. Every booking starts with two design meetings and a mood board, and the lead designer is on site for Premium events.',
    category: 'DECORATION_SETUP',
    featured: true,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Bishoftu', 'Adama', 'Hawassa'],
    tags: ['service:draping', 'service:table-styling', 'service:lighting', 'service:ceremony', 'style:classic', 'style:glamorous', 'style:rustic'],
    features: ['Two design meetings and a mood board', 'Installed the day before or the morning of', 'Own stock of chandeliers and linen'],
    policies: [DEPOSIT, 'The venue must allow access 8 hours before guests arrive.'],
    cancellationPolicy: 'Full refund up to 45 days before; 50 % up to 21 days before.',
    maxCapacity: null,
    workingDays: ALL_WEEK,
    leadTimeDays: 30,
    images: [
      'A barn reception hall with white draping and a crystal chandelier',
      'Reception tables with candles, glassware and gold balloons',
      'A wooden ceremony arch dressed with flowers and fabric',
      'Two ceremony chairs dressed with flowers on a lawn',
      'An outdoor autumn ceremony aisle lined with guests',
    ],
    services: [
      {
        name: 'Reception styling',
        description: 'Complete styling for receptions of up to 300 guests.',
        pricingModel: 'PACKAGE_TIERS',
        photos: [1],
        specs: [
          ['Guests', 'Up to 300'],
          ['Consultation', 'Two design meetings and a mood board'],
          ['Setup', 'The day before or the morning of'],
        ],
        packages: [
          { name: 'Basic', priceMinor: etb(45_000), unit: 'PER_EVENT', includes: ['Table linen and napkins', 'Simple centrepieces with candles', 'Welcome sign', 'Setup and breakdown'] },
          { name: 'Standard', priceMinor: etb(95_000), unit: 'PER_EVENT', includes: ['Everything in Basic', 'Ceiling and backdrop draping', 'Fresh-flower centrepieces', 'Stage backdrop', 'Warm uplighting'] },
          { name: 'Premium', priceMinor: etb(180_000), unit: 'PER_EVENT', includes: ['Everything in Standard', 'Chandeliers and hanging installations', 'Head-table floral runner', 'Lounge area styling', 'Lead designer on the day'] },
        ],
        extras: [
          { name: 'Extra guest table styled', priceMinor: etb(1_800), unit: 'PER_ITEM', max: 40 },
          { name: 'Photo backdrop wall', priceMinor: etb(15_000), unit: 'PER_EVENT' },
          { name: 'Next-day breakdown', priceMinor: etb(6_000), unit: 'PER_EVENT' },
        ],
      },
      {
        name: 'Ceremony setup',
        description: 'Aisle, arch and seating for an indoor or garden ceremony.',
        pricingModel: 'PACKAGE_TIERS',
        photos: [3],
        specs: [['Seating', 'Chair dressing for up to 150 guests']],
        packages: [
          { name: 'Basic', priceMinor: etb(25_000), unit: 'PER_EVENT', includes: ['Aisle runner', 'Chair dressing for 50 guests', 'Small floral arch'] },
          { name: 'Standard', priceMinor: etb(48_000), unit: 'PER_EVENT', includes: ['Aisle runner and petals', 'Chair dressing for 100 guests', 'Draped floral arch'] },
          { name: 'Premium', priceMinor: etb(85_000), unit: 'PER_EVENT', includes: ['Lined aisle with lanterns', 'Chair dressing for 150 guests', 'Statement floral arch', 'Signing table styling'] },
        ],
      },
    ],
    reviews: [
      { author: 'Meron G.', rating: 5, title: 'Our hall was unrecognisable', body: 'The chandeliers and draping turned a plain hall into something out of a film.', eventType: 'WEDDING' },
      { author: 'Nahom T.', rating: 5, title: 'Thoughtful designers', body: 'They listened, sketched and delivered exactly the mood board.', eventType: 'GALA' },
      { author: 'Hanna T.', rating: 4, title: 'Lovely ceremony arch', body: 'Gorgeous work. Setup ran close to the start time.', eventType: 'WEDDING' },
    ],
  },
  {
    slug: 'bloom-atelier',
    name: 'Bloom Atelier',
    tagline: 'Garden-style florals for bouquets, tables and ceremonies',
    description:
      'A florist working with seasonal stems from growers around Addis Ababa. Bridal flowers are made the morning of your wedding; table arrangements are built to your colours and delivered to the venue.',
    category: 'DECORATION_SETUP',
    featured: false,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Bishoftu'],
    tags: ['service:florals', 'style:garden', 'style:classic', 'style:rustic'],
    features: ['Seasonal stems from local growers', 'Bridal flowers made on the morning', 'Vases collected after the event'],
    policies: ['A 40 % deposit confirms the order.', 'Exact stems depend on the season; colours are guaranteed.'],
    cancellationPolicy: 'Full refund up to 21 days before the event.',
    maxCapacity: null,
    workingDays: MON_SAT,
    leadTimeDays: 14,
    images: [
      "A florist's shopfront crowded with buckets of fresh flowers",
      'A bridal bouquet of peach and white roses',
      'A rustic dessert table with wildflowers in bottles',
      'A bride holding a bouquet of roses and eucalyptus',
    ],
    services: [
      {
        name: 'Bridal flowers',
        description: 'Bouquets and buttonholes for the bridal party.',
        pricingModel: 'PACKAGE_TIERS',
        photos: [2],
        specs: [['Made', 'On the morning of the wedding']],
        packages: [
          { name: 'Basic', priceMinor: etb(6_500), unit: 'PER_EVENT', includes: ['Bridal bouquet', "Groom's buttonhole"] },
          { name: 'Standard', priceMinor: etb(14_000), unit: 'PER_EVENT', includes: ['Bridal bouquet', "Three bridesmaids' bouquets", 'Six buttonholes'] },
          { name: 'Premium', priceMinor: etb(26_000), unit: 'PER_EVENT', includes: ['Bridal bouquet and hair flowers', "Six bridesmaids' bouquets", 'Twelve buttonholes', 'Flower-girl crown'] },
        ],
        extras: [
          { name: 'Extra buttonhole', priceMinor: etb(450), unit: 'PER_ITEM', max: 30 },
          { name: 'Wrist corsage', priceMinor: etb(650), unit: 'PER_ITEM', max: 20 },
        ],
      },
      {
        name: 'Table centrepieces',
        description: 'Arrangements for guest and head tables, delivered and placed.',
        pricingModel: 'ITEM_RENTAL',
        photos: [3],
        specs: [['Vases', 'Supplied and collected after the event']],
        packages: [
          { name: 'Bud vase trio', priceMinor: etb(900), unit: 'PER_ITEM', min: 5, max: 60, includes: ['Three vases with seasonal stems', 'Delivery and placement'] },
          { name: 'Low garden arrangement', priceMinor: etb(2_400), unit: 'PER_ITEM', min: 5, max: 60, includes: ['Low arrangement in a ceramic bowl', 'Delivery and placement'] },
          { name: 'Tall statement arrangement', priceMinor: etb(5_800), unit: 'PER_ITEM', min: 2, max: 30, includes: ['Tall glass vase with cascading stems', 'Delivery and placement'] },
        ],
      },
    ],
    reviews: [
      { author: 'Liya K.', rating: 5, title: 'Dreamy bouquet', body: 'Peach roses and eucalyptus, exactly as we pictured, and it lasted all night.', eventType: 'WEDDING' },
      { author: 'Ruth D.', rating: 4, title: 'Beautiful tables', body: 'Lovely arrangements; a few stems were swapped for the season, as they warned us.', eventType: 'BIRTHDAY' },
    ],
  },
  {
    slug: 'gala-light-and-balloon-studio',
    name: 'Gala Light & Balloon Studio',
    tagline: 'Balloon installations and mood lighting with a sense of theatre',
    description:
      'Organic balloon arches, ceiling installations and wireless uplighting that change the feel of a room in an afternoon. Popular for birthdays, launches and the reception after the ceremony.',
    category: 'DECORATION_SETUP',
    featured: false,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Adama'],
    tags: ['service:balloons', 'service:lighting', 'service:draping', 'style:modern', 'style:glamorous'],
    features: ['Biodegradable latex balloons', 'Wireless uplights in any colour', 'On-site stylist for Premium'],
    policies: [DEPOSIT, 'Outdoor balloon work depends on the weather on the day.'],
    cancellationPolicy: 'Full refund up to 10 days before the event.',
    maxCapacity: null,
    workingDays: ALL_WEEK,
    leadTimeDays: 7,
    images: [
      'A wedding couple releasing red and white balloons by a pool',
      'Wine glasses on a table lit in purple and pink',
      'A ceiling of colourful helium balloons',
      'A loft room with sheer white curtains and string lights',
    ],
    services: [
      {
        name: 'Balloon installations',
        description: 'Arches, columns and ceiling installations in your colours.',
        pricingModel: 'PACKAGE_TIERS',
        photos: [3],
        specs: [['Balloons', 'Biodegradable latex']],
        packages: [
          { name: 'Basic', priceMinor: etb(8_500), unit: 'PER_EVENT', includes: ['Two balloon columns', 'Entrance garland, 3 m'] },
          { name: 'Standard', priceMinor: etb(18_000), unit: 'PER_EVENT', includes: ['Organic balloon arch', 'Two balloon columns', 'Table clusters for 10 tables'] },
          { name: 'Premium', priceMinor: etb(35_000), unit: 'PER_EVENT', includes: ['Ceiling installation', 'Organic balloon arch', 'Personalised name balloons', 'On-site stylist'] },
        ],
        extras: [{ name: 'Extra table cluster', priceMinor: etb(600), unit: 'PER_ITEM', max: 40 }],
      },
      {
        name: 'Mood lighting',
        description: 'Uplighting, fairy-light canopies and pin-spots.',
        pricingModel: 'PACKAGE_TIERS',
        photos: [2],
        specs: [['Control', 'Wireless, any colour']],
        packages: [
          { name: 'Basic', priceMinor: etb(12_000), unit: 'PER_EVENT', includes: ['12 wireless uplights', 'Colour of your choice'] },
          { name: 'Standard', priceMinor: etb(26_000), unit: 'PER_EVENT', includes: ['24 wireless uplights', 'Fairy-light canopy', 'Pin-spots on centrepieces'] },
          { name: 'Premium', priceMinor: etb(48_000), unit: 'PER_EVENT', includes: ['Full room colour wash', 'Fairy-light canopy', 'Monogram projection', 'Technician all night'] },
        ],
      },
    ],
    reviews: [
      { author: 'Bethlehem A.', rating: 5, title: 'Wow factor', body: 'The balloon ceiling made the photos. Set up in under three hours.', eventType: 'BIRTHDAY' },
      { author: 'Samuel A.', rating: 4, title: 'Great lighting', body: 'The room glowed. We would have liked one more colour change during the night.', eventType: 'PRODUCT_LAUNCH' },
    ],
  },

  // ── Photography & Media ────────────────────────────────────────────────────────────────────
  {
    slug: 'golden-hour-studio',
    name: 'Golden Hour Studio',
    tagline: 'Natural, documentary wedding photography',
    description:
      'Two photographers who stay out of the way and catch what actually happened: the nerves, the laughter, the late-night dancing. Coverage by the hour or by the day, with a private online gallery four weeks later.',
    category: 'PHOTOGRAPHY_MEDIA',
    featured: true,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Bishoftu', 'Hawassa', 'Bahir Dar', 'Gondar'],
    tags: ['service:photography', 'style:documentary', 'style:editorial'],
    features: ['Lead and second photographer', 'Online gallery in four weeks', 'Printed albums made in-house'],
    policies: [DEPOSIT, 'Travel beyond Addis Ababa is charged at cost.'],
    cancellationPolicy: 'Deposit refunded up to 60 days before the wedding.',
    maxCapacity: null,
    workingDays: ALL_WEEK,
    leadTimeDays: 30,
    images: [
      'Wedding guests throwing petals over a kissing couple',
      'A bride and groom on a pebble beach, her veil lifting in the wind',
      'A laughing couple walking under palm trees',
      'A couple embracing beneath a veil in a wheat field',
      'Two wedding rings resting on pink peonies',
    ],
    services: [
      {
        name: 'Wedding photography',
        description: 'Coverage by the hour, half day or full day.',
        pricingModel: 'TIME_BASED',
        photos: [1],
        specs: [
          ['Photographers', 'Lead plus second shooter (packages)'],
          ['Delivery', 'Online gallery in 4 weeks'],
          ['Edited photos', 'About 60 per hour of coverage'],
        ],
        packages: [
          { name: 'By the hour', priceMinor: etb(4_500), unit: 'PER_HOUR', min: 3, max: 12, includes: ['One photographer', 'Edited high-resolution photos', 'Private online gallery'] },
          { name: 'Half day · 6 hours', priceMinor: etb(32_000), unit: 'PER_EVENT', includes: ['Lead and second photographer', 'About 400 edited photos', 'Private online gallery'] },
          { name: 'Full day · 12 hours', priceMinor: etb(55_000), unit: 'PER_EVENT', includes: ['Lead and second photographer', 'Getting ready to first dance', 'About 800 edited photos', 'Engagement session'] },
        ],
        extras: [
          { name: 'Printed album (30 pages)', priceMinor: etb(12_000), unit: 'PER_EVENT' },
          { name: 'Extra hour', priceMinor: etb(4_500), unit: 'PER_HOUR', max: 4 },
          { name: 'Same-day slideshow', priceMinor: etb(6_000), unit: 'PER_EVENT' },
        ],
      },
      {
        name: 'Engagement session',
        description: 'A relaxed session at one location of your choice.',
        pricingModel: 'TIME_BASED',
        photos: [3],
        specs: [['Duration', '90 minutes']],
        packages: [{ name: '90-minute session', priceMinor: etb(8_500), unit: 'PER_EVENT', includes: ['One location', '40 edited photos'] }],
      },
    ],
    reviews: [
      { author: 'Selam W.', rating: 5, title: 'We relive the day every week', body: 'They caught moments we never saw. Gallery arrived a few days early.', eventType: 'WEDDING' },
      { author: 'Dawit M.', rating: 5, title: 'Invisible and brilliant', body: 'Guests barely noticed them, and the photos are full of life.', eventType: 'WEDDING' },
    ],
  },
  {
    slug: 'frame-and-motion-films',
    name: 'Frame & Motion Films',
    tagline: 'Cinematic event films and studio portraits',
    description:
      'Short, story-driven films of weddings, galas and launches, cut to music and delivered in 4K. The studio also takes portrait sessions for couples, families and teams.',
    category: 'PHOTOGRAPHY_MEDIA',
    featured: false,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Bishoftu', 'Adama'],
    tags: ['service:videography', 'service:editing', 'service:studio', 'style:cinematic'],
    features: ['4K delivery', 'Licensed music', 'Teaser within 48 hours on Premium'],
    policies: [DEPOSIT, 'Two rounds of edit changes are included.'],
    cancellationPolicy: 'Full refund up to 30 days before the event.',
    maxCapacity: null,
    workingDays: ALL_WEEK,
    leadTimeDays: 21,
    images: [
      'A photo studio with softboxes and a white backdrop',
      'A video editing timeline on a monitor',
      'A hand holding a camera against the sun',
      'A photographer tossing a camera in a forest',
    ],
    services: [
      {
        name: 'Event film',
        description: 'A highlight film and full edits of the ceremony and speeches.',
        pricingModel: 'PACKAGE_TIERS',
        photos: [2],
        specs: [
          ['Resolution', '4K'],
          ['Music', 'Licensed tracks'],
        ],
        packages: [
          { name: 'Basic', priceMinor: etb(28_000), unit: 'PER_EVENT', includes: ['One videographer for 5 hours', '3-minute highlight film'] },
          { name: 'Standard', priceMinor: etb(52_000), unit: 'PER_EVENT', includes: ['Two videographers for 8 hours', '5-minute highlight film', 'Full ceremony and speeches edit'] },
          { name: 'Premium', priceMinor: etb(90_000), unit: 'PER_EVENT', includes: ['Two videographers and a drone pilot all day', '8-minute cinematic film', 'Full ceremony and speeches edit', 'Teaser within 48 hours'] },
        ],
        extras: [
          { name: 'Raw footage on a drive', priceMinor: etb(5_000), unit: 'PER_EVENT' },
          { name: 'Extra hour', priceMinor: etb(5_500), unit: 'PER_HOUR', max: 4 },
        ],
      },
      {
        name: 'Studio portraits',
        description: 'Portraits in our lit studio, by the hour.',
        pricingModel: 'TIME_BASED',
        photos: [1],
        specs: [['Studio', 'Softbox lighting and backdrops']],
        packages: [{ name: 'Studio hour', priceMinor: etb(3_800), unit: 'PER_HOUR', min: 1, max: 6, includes: ['Studio and lighting', 'Photographer', '15 edited portraits per hour'] }],
      },
    ],
    reviews: [
      { author: 'Michael H.', rating: 5, title: 'Goosebumps', body: 'The highlight film made our parents cry. Worth every birr.', eventType: 'WEDDING' },
      { author: 'Sara L.', rating: 4, title: 'Polished launch video', body: 'Great result; the first cut took a little longer than promised.', eventType: 'PRODUCT_LAUNCH' },
    ],
  },
  {
    slug: 'skyline-aerial-media',
    name: 'Skyline Aerial Media',
    tagline: 'Drone films and aerial stills, flown by licensed pilots',
    description:
      'Aerial footage that shows the scale of a venue and the shape of a crowd. Every flight is planned with the venue, and the pilot hands over 4K footage and edited stills after the event.',
    category: 'PHOTOGRAPHY_MEDIA',
    featured: false,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Bishoftu', 'Hawassa', 'Bahir Dar'],
    tags: ['service:drone', 'style:cinematic'],
    features: ['Licensed pilots', 'Flights planned with the venue', '4K video and 20 MP stills'],
    policies: [DEPOSIT, 'Flights are weather-dependent; unused hours are refunded.'],
    cancellationPolicy: 'Full refund up to 7 days before the event.',
    maxCapacity: null,
    workingDays: ALL_WEEK,
    leadTimeDays: 7,
    images: ['A white drone hovering low over water', 'A drone flying above the sea', 'A photographer on a mountain above the clouds'],
    services: [
      {
        name: 'Drone coverage',
        description: 'Aerial video and stills by the hour or for the whole event.',
        pricingModel: 'TIME_BASED',
        photos: [1],
        specs: [
          ['Permissions', 'Flights planned with venue permission'],
          ['Output', '4K video and 20 MP stills'],
        ],
        packages: [
          { name: 'By the hour', priceMinor: etb(5_000), unit: 'PER_HOUR', min: 2, max: 8, includes: ['Licensed pilot', '4K footage', 'Ten edited aerial stills per hour'] },
          { name: 'Event package', priceMinor: etb(26_000), unit: 'PER_EVENT', includes: ['Up to 6 hours on site', '90-second aerial film', '40 edited aerial stills'] },
        ],
        extras: [{ name: 'Second drone and pilot', priceMinor: etb(12_000), unit: 'PER_EVENT' }],
      },
    ],
    reviews: [
      { author: 'Yonas B.', rating: 5, title: 'Epic opening shot', body: 'The aerial of the lake opens our wedding film. Pilot was careful around guests.', eventType: 'WEDDING' },
      { author: 'Abel N.', rating: 4, title: 'Great footage', body: 'Wind grounded the drone for an hour, but they refunded it without asking.', eventType: 'CORPORATE' },
    ],
  },

  // ── Rentals & Equipment ────────────────────────────────────────────────────────────────────
  {
    slug: 'stagecraft-av-rentals',
    name: 'Stagecraft AV Rentals',
    tagline: 'Sound, light, stages and screens, with technicians who stay',
    description:
      'Professional audio-visual hire for speeches, concerts and conferences. Everything is delivered, rigged and run by our technicians, from a two-speaker speech system to a full concert stage with moving lights and an LED wall.',
    category: 'RENTALS_EQUIPMENT',
    featured: true,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Bishoftu', 'Adama', 'Hawassa'],
    tags: ['equipment:sound', 'equipment:lighting', 'equipment:staging', 'equipment:projection', 'delivery:delivery', 'delivery:setup', 'delivery:technician'],
    features: ['Delivery included in Addis Ababa', 'Rigged and run by technicians', 'Backup microphones on every booking'],
    policies: [DEPOSIT, 'Equipment is insured; damage beyond normal use is charged at repair cost.'],
    cancellationPolicy: 'Full refund up to 14 days before; 50 % up to 3 days before.',
    maxCapacity: null,
    workingDays: ALL_WEEK,
    leadTimeDays: 5,
    images: [
      'An outdoor stage truss with lights and haze',
      'Stage lights beaming over a concert crowd',
      'A wooden studio speaker in teal light',
      'A microphone in front of an audience',
      'A projector beaming light through haze',
    ],
    services: [
      {
        name: 'Sound systems',
        description: 'Speech and party systems, delivered and operated.',
        pricingModel: 'ITEM_RENTAL',
        photos: [3],
        specs: [
          ['Delivery', 'Included in Addis Ababa'],
          ['Setup', 'By our technician'],
        ],
        packages: [
          { name: 'Speech system · up to 150 guests', priceMinor: etb(9_000), unit: 'PER_DAY', max: 7, includes: ['Two speakers on stands', 'Mixer', 'Two wireless microphones', 'Technician for setup'] },
          { name: 'Party system · up to 400 guests', priceMinor: etb(22_000), unit: 'PER_DAY', max: 7, includes: ['Line-array speakers and subwoofers', '16-channel mixer', 'Four wireless microphones', 'Technician for the whole event'] },
        ],
        extras: [{ name: 'Extra wireless microphone', priceMinor: etb(600), unit: 'PER_ITEM', max: 10 }],
      },
      {
        name: 'Lighting & staging',
        description: 'Stage platforms, moving lights and truss.',
        pricingModel: 'ITEM_RENTAL',
        photos: [1],
        specs: [['Rigging', 'By our crew']],
        packages: [
          { name: 'Stage platform section (2 m²)', priceMinor: etb(1_200), unit: 'PER_ITEM_PER_DAY', min: 4, max: 40, includes: ['Carpeted deck', 'Skirting', 'Steps and rails'] },
          { name: 'Moving-head light', priceMinor: etb(1_800), unit: 'PER_ITEM_PER_DAY', min: 2, max: 24, includes: ['DMX control', 'Rigging'] },
          { name: 'Truss frame 6 m × 4 m', priceMinor: etb(14_000), unit: 'PER_DAY', max: 7, includes: ['Truss frame', 'Rigging crew'] },
        ],
      },
      {
        name: 'Projection & screens',
        description: 'Projectors, screens and LED walls.',
        pricingModel: 'ITEM_RENTAL',
        photos: [5],
        specs: [['Signal', 'HDMI from any laptop']],
        packages: [
          { name: 'Projector and 3 m screen', priceMinor: etb(6_500), unit: 'PER_DAY', max: 7, includes: ['5,000-lumen projector', 'Tripod screen', 'Cables and clicker'] },
          { name: 'LED wall (per m²)', priceMinor: etb(4_500), unit: 'PER_ITEM_PER_DAY', min: 6, max: 30, includes: ['Outdoor-rated panels', 'Video processor', 'Operator'] },
        ],
      },
    ],
    reviews: [
      { author: 'Kidus F.', rating: 5, title: 'Flawless conference', body: 'Two days, four rooms, not one microphone dropout.', eventType: 'CONFERENCE' },
      { author: 'Nahom T.', rating: 5, title: 'Concert-grade', body: 'The stage and lights looked incredible. Crew packed down fast.', eventType: 'GALA' },
    ],
  },
  {
    slug: 'hearth-and-haven-furniture-hire',
    name: 'Hearth & Haven Furniture Hire',
    tagline: 'Lounge sets, armchairs and seating for stylish events',
    description:
      'Furniture that turns a venue into a living room: lounge sets for cocktail corners, tufted armchairs for the head table, and upholstered chairs and bar stools in any quantity. Delivered, placed and collected.',
    category: 'RENTALS_EQUIPMENT',
    featured: false,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Sebeta', 'Bishoftu'],
    tags: ['equipment:furniture', 'delivery:delivery', 'delivery:setup'],
    features: ['Cleaned and inspected after every hire', 'Delivery and collection included', 'Set out to your seating plan'],
    policies: [DEPOSIT, 'A refundable damage deposit of 10 % is held until collection.'],
    cancellationPolicy: 'Full refund up to 7 days before delivery.',
    maxCapacity: null,
    workingDays: ALL_WEEK,
    leadTimeDays: 7,
    images: [
      'A bright lounge with armchairs, sofas and a floor lamp',
      'A white tufted armchair',
      'A grey upholstered dining chair with wooden legs',
      'A whitewashed wooden bar stool',
    ],
    services: [
      {
        name: 'Lounge furniture',
        description: 'Lounge sets and statement armchairs.',
        pricingModel: 'ITEM_RENTAL',
        photos: [1],
        specs: [['Lounge set', 'Sofa, two armchairs and a coffee table']],
        packages: [
          { name: 'Lounge set', priceMinor: etb(4_800), unit: 'PER_ITEM_PER_DAY', max: 12, includes: ['Delivery and placement', 'Cleaned and inspected'] },
          { name: 'Tufted armchair', priceMinor: etb(900), unit: 'PER_ITEM_PER_DAY', min: 2, max: 30, includes: ['Delivery and placement'] },
        ],
      },
      {
        name: 'Chairs & bar seating',
        description: 'Upholstered dining chairs and bar stools in any quantity.',
        pricingModel: 'ITEM_RENTAL',
        photos: [3],
        specs: [['Stock', 'Up to 500 dining chairs']],
        packages: [
          { name: 'Upholstered dining chair', priceMinor: etb(150), unit: 'PER_ITEM_PER_DAY', min: 20, max: 500, includes: ['Delivery and collection', 'Stacked or set out to plan'] },
          { name: 'Bar stool', priceMinor: etb(250), unit: 'PER_ITEM_PER_DAY', min: 4, max: 80, includes: ['Delivery and collection'] },
        ],
        extras: [
          { name: 'Set out to your seating plan', priceMinor: etb(3_500), unit: 'PER_EVENT' },
          { name: 'Chair cover with sash', priceMinor: etb(60), unit: 'PER_ITEM', max: 500 },
        ],
      },
    ],
    reviews: [
      { author: 'Liya K.', rating: 5, title: 'Made our lounge corner', body: 'Guests spent the whole night on those sofas.', eventType: 'CELEBRATION' },
      { author: 'Michael H.', rating: 4, title: 'Solid chairs', body: 'Three hundred chairs, all clean. Collection came the next afternoon rather than the morning.', eventType: 'CONFERENCE' },
    ],
  },
  {
    slug: 'canopy-and-glow-outdoor-hire',
    name: 'Canopy & Glow Outdoor Hire',
    tagline: 'Marquees, bell tents and festoon lighting for outdoor events',
    description:
      'Everything an outdoor celebration needs to feel like a room: stretch canopies, clear-span marquees, glamping bell tents for overnight guests, and warm festoon lighting strung overhead.',
    category: 'RENTALS_EQUIPMENT',
    featured: false,
    city: 'Bishoftu',
    region: 'Oromia',
    serviceAreas: ['Bishoftu', 'Addis Ababa', 'Adama', 'Hawassa'],
    tags: ['equipment:tents', 'equipment:lighting', 'delivery:setup', 'delivery:delivery'],
    features: ['Installed and removed by our crew', 'Wind-rated marquees', 'Flooring and heaters available'],
    policies: [DEPOSIT, 'Ground must be level and free of underground cables.'],
    cancellationPolicy: 'Full refund up to 21 days before; 50 % up to 7 days before.',
    maxCapacity: null,
    workingDays: ALL_WEEK,
    leadTimeDays: 14,
    images: [
      'Guests dancing in a canvas tent hung with bunting',
      'Festoon bulbs strung under a canopy',
      'A bell tent on a hilltop at sunrise',
      'The view from inside a tent onto a forest',
    ],
    services: [
      {
        name: 'Event tents',
        description: 'Canopies and marquees for 80 to 250 guests, plus bell tents for overnight stays.',
        pricingModel: 'ITEM_RENTAL',
        photos: [1],
        specs: [
          ['Sizes', '6 m bell tent to 12 m × 30 m marquee'],
          ['Flooring', 'Optional, per m²'],
        ],
        packages: [
          { name: 'Stretch canopy · up to 80 guests', priceMinor: etb(18_000), unit: 'PER_DAY', max: 5, includes: ['Canopy and poles', 'Installation and removal'] },
          { name: 'Marquee · up to 250 guests', priceMinor: etb(55_000), unit: 'PER_DAY', max: 5, includes: ['Clear-span frame marquee', 'Side walls', 'Installation and removal'] },
          { name: 'Glamping bell tent', priceMinor: etb(3_500), unit: 'PER_ITEM_PER_DAY', max: 20, includes: ['Bell tent with groundsheet', 'Two single beds and linen'] },
        ],
        extras: [
          { name: 'Wooden flooring (per m²)', priceMinor: etb(350), unit: 'PER_ITEM', max: 400 },
          { name: 'Patio heater', priceMinor: etb(900), unit: 'PER_ITEM', max: 12 },
        ],
      },
      {
        name: 'Festoon lighting',
        description: 'Warm-white festoon runs strung overhead.',
        pricingModel: 'ITEM_RENTAL',
        photos: [2],
        specs: [['Bulbs', 'Warm white, dimmable']],
        packages: [{ name: 'Festoon run (10 m)', priceMinor: etb(650), unit: 'PER_ITEM_PER_DAY', min: 2, max: 40, includes: ['Warm-white bulbs', 'Rigging'] }],
      },
    ],
    reviews: [
      { author: 'Sara L.', rating: 5, title: 'Magical evening', body: 'The marquee and festoons made our garden party feel like a festival.', eventType: 'WEDDING' },
      { author: 'Abel N.', rating: 4, title: 'Great bell tents', body: 'Guests loved staying over. Bring extra blankets, nights get cold.', eventType: 'CELEBRATION' },
    ],
  },

  // ── Accommodation ──────────────────────────────────────────────────────────────────────────
  {
    slug: 'acacia-crest-hotel',
    name: 'Acacia Crest Hotel',
    tagline: 'Room blocks for wedding guests in the heart of Addis Ababa',
    description:
      'A city hotel with group rates for event guests: superior doubles, deluxe kings and junior suites around a palm-shaded courtyard. Breakfast and an arrival shuttle from the airport are included.',
    category: 'ACCOMMODATION',
    featured: true,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa'],
    tags: ['type:hotel', 'amenity:breakfast', 'amenity:airport-shuttle', 'amenity:spa'],
    features: ['Group rate from 5 rooms', 'Breakfast included', 'Airport shuttle on arrival', 'Courtyard and spa'],
    policies: ['Room blocks are held until 21 days before arrival.', 'Check-in from 14:00, check-out until 12:00.'],
    cancellationPolicy: 'Rooms can be released free of charge up to 21 days before arrival.',
    maxCapacity: 160,
    workingDays: ALL_WEEK,
    leadTimeDays: 3,
    images: [
      'A classic hotel bedroom with a velvet sofa and tall curtains',
      'A modern hotel bedroom with grey panelling',
      'A bright hotel room with a grey headboard',
      'A hotel courtyard with balconies and palm trees',
    ],
    services: [
      {
        name: 'Superior double',
        subtitle: '24 m² · queen bed',
        description: 'A bright, quiet room on the courtyard side with a queen bed and a work desk, at a group rate for your guests.',
        pricingModel: 'ROOM_NIGHTS',
        capacity: 2,
        features: ['Breakfast for two', 'Courtyard side', 'Airport shuttle on arrival'],
        photos: [3],
        specs: [
          ['Bed', 'Queen'],
          ['Size', '24 m²'],
          ['Sleeps', '2'],
          ['Check-in', '14:00'],
        ],
        packages: [
          { name: 'Room night', priceMinor: etb(6_800), unit: 'PER_ROOM_PER_NIGHT', capacity: 2, max: 40, includes: ['Breakfast for two', 'Wi-Fi', 'Airport shuttle on arrival'] },
        ],
        extras: [
          { name: 'Extra bed', priceMinor: etb(1_800), unit: 'PER_ITEM', max: 20 },
          { name: 'Welcome gift in each room (per guest)', priceMinor: etb(450), unit: 'PER_PERSON', max: 160 },
        ],
      },
      {
        name: 'Deluxe king',
        subtitle: '32 m² · king bed',
        description: 'A larger room with a king bed, a rain shower and late check-out — the one to give the couple’s parents.',
        pricingModel: 'ROOM_NIGHTS',
        capacity: 2,
        features: ['Breakfast for two', 'Rain shower', 'Late check-out until 14:00'],
        photos: [2],
        specs: [
          ['Bed', 'King'],
          ['Size', '32 m²'],
          ['Sleeps', '2'],
          ['Check-in', '14:00'],
        ],
        packages: [
          { name: 'Room night', priceMinor: etb(9_200), unit: 'PER_ROOM_PER_NIGHT', capacity: 2, max: 25, includes: ['Breakfast for two', 'Wi-Fi', 'Late check-out until 14:00'] },
        ],
        extras: [
          { name: 'Extra bed', priceMinor: etb(1_800), unit: 'PER_ITEM', max: 20 },
          { name: 'Welcome gift in each room (per guest)', priceMinor: etb(450), unit: 'PER_PERSON', max: 160 },
        ],
      },
      {
        name: 'Junior suite',
        subtitle: '48 m² · king bed and lounge',
        description: 'A suite with a separate lounge and balcony over the palm courtyard, with spa access included.',
        pricingModel: 'ROOM_NIGHTS',
        capacity: 3,
        features: ['Separate lounge', 'Balcony over the courtyard', 'Spa access'],
        photos: [1, 4],
        specs: [
          ['Bed', 'King, sofa bed in the lounge'],
          ['Size', '48 m²'],
          ['Sleeps', '3'],
          ['Check-in', '14:00'],
        ],
        packages: [
          { name: 'Room night', priceMinor: etb(15_500), unit: 'PER_ROOM_PER_NIGHT', capacity: 3, max: 6, includes: ['Breakfast', 'Separate lounge', 'Spa access'] },
        ],
        extras: [
          { name: 'Extra bed', priceMinor: etb(1_800), unit: 'PER_ITEM', max: 20 },
          { name: 'Welcome gift in each room (per guest)', priceMinor: etb(450), unit: 'PER_PERSON', max: 160 },
        ],
      },
    ],
    reviews: [
      { author: 'Ruth D.', rating: 5, title: 'Easy for our guests', body: 'Forty guests from abroad, all collected at the airport and settled within the hour.', eventType: 'WEDDING' },
      { author: 'Kidus F.', rating: 4, title: 'Comfortable rooms', body: 'Lovely courtyard and breakfast. Street noise in the front rooms.', eventType: 'CONFERENCE' },
    ],
  },
  {
    slug: 'lakeview-haven-resort',
    name: 'Lakeview Haven Resort',
    tagline: 'A lakeside resort for wedding weekends and retreats',
    description:
      'Pools, gardens and rooms facing the crater lakes of Bishoftu, an hour from Addis Ababa. Book rooms for your guests, or take the whole resort for a wedding weekend.',
    category: 'ACCOMMODATION',
    featured: false,
    city: 'Bishoftu',
    region: 'Oromia',
    serviceAreas: ['Bishoftu'],
    tags: ['type:resort', 'amenity:pool', 'amenity:spa', 'amenity:breakfast'],
    features: ['Infinity pool and cabanas', 'Spa with six treatment rooms', 'Whole-resort buyouts'],
    policies: ['A 50 % deposit confirms a buyout.', 'Room blocks are held until 30 days before arrival.'],
    cancellationPolicy: 'Rooms free to release up to 30 days before; buyouts refundable up to 90 days before.',
    maxCapacity: 220,
    workingDays: ALL_WEEK,
    leadTimeDays: 7,
    images: [
      'An infinity pool with draped cabanas at dusk',
      'A white resort building beside a long pool',
      'A palm-fringed pool at sunset',
      'A resort bedroom opening onto a garden',
    ],
    services: [
      {
        name: 'Garden & lake-view rooms',
        subtitle: 'Doubles opening onto the gardens or the lake',
        description: 'Rooms for your guests with breakfast, pool and garden access; choose the garden side or a balcony over the lake.',
        pricingModel: 'ROOM_NIGHTS',
        capacity: 2,
        features: ['Breakfast for two', 'Pool and garden access', 'Lake-view balconies available'],
        photos: [4],
        specs: [
          ['Bed', 'King or twin'],
          ['Sleeps', '2'],
          ['Breakfast', 'Included'],
        ],
        packages: [
          { name: 'Garden room', priceMinor: etb(8_500), unit: 'PER_ROOM_PER_NIGHT', capacity: 2, max: 30, includes: ['Breakfast for two', 'Pool and garden access'] },
          { name: 'Lake-view room', priceMinor: etb(11_800), unit: 'PER_ROOM_PER_NIGHT', capacity: 2, max: 24, includes: ['Breakfast for two', 'Balcony over the lake', 'Pool and garden access'] },
        ],
        extras: [{ name: 'Spa treatment (60 minutes)', priceMinor: etb(2_600), unit: 'PER_PERSON', max: 50 }],
      },
      {
        name: 'Pool villa',
        subtitle: 'Two bedrooms · private plunge pool',
        description: 'A two-bedroom villa with its own plunge pool and butler: the bridal suite of the weekend, or a family hideaway.',
        pricingModel: 'ROOM_NIGHTS',
        capacity: 4,
        features: ['Private plunge pool', 'Butler service', 'Breakfast for four'],
        photos: [3, 2],
        specs: [
          ['Bedrooms', '2'],
          ['Sleeps', '4'],
          ['Pool', 'Private plunge pool'],
        ],
        packages: [
          { name: 'Villa night', priceMinor: etb(24_000), unit: 'PER_ROOM_PER_NIGHT', capacity: 4, max: 8, includes: ['Breakfast for four', 'Private plunge pool', 'Butler service'] },
        ],
        extras: [{ name: 'Spa treatment (60 minutes)', priceMinor: etb(2_600), unit: 'PER_PERSON', max: 50 }],
      },
      {
        name: 'Wedding weekend buyout',
        description: 'The whole resort for two nights, for up to 120 guests.',
        pricingModel: 'PACKAGE_TIERS',
        capacity: 120,
        features: ['All 62 rooms and villas', 'Pool and gardens for private events', 'Breakfast for every guest'],
        photos: [1],
        specs: [['Rooms', 'All 62 rooms and villas']],
        packages: [
          { name: 'Two nights · whole resort', priceMinor: etb(1_150_000), unit: 'PER_EVENT', capacity: 120, includes: ['All 62 rooms for two nights', 'Breakfast for every guest', 'Pool and gardens for private events'] },
        ],
      },
    ],
    reviews: [
      { author: 'Hanna T.', rating: 5, title: 'Perfect wedding weekend', body: 'Having everyone in one place by the lake made the whole weekend.', eventType: 'WEDDING' },
      { author: 'Samuel A.', rating: 5, title: 'Restful retreat', body: 'Our team retreat ended at the pool every evening. Great spa.', eventType: 'CORPORATE' },
    ],
  },
  {
    slug: 'juniper-serviced-apartments',
    name: 'Juniper Serviced Apartments',
    tagline: 'Apartments with kitchens for families staying a while',
    description:
      'Studios and one- and two-bedroom apartments with full kitchens, ideal for family flying in for a week of celebrations. Weekly cleaning and airport pickups on request.',
    category: 'ACCOMMODATION',
    featured: false,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa'],
    tags: ['type:apartment', 'amenity:kitchen', 'amenity:airport-shuttle'],
    features: ['Full kitchens', 'Weekly cleaning', 'Washer-dryer in every apartment'],
    policies: ['Minimum stay of two nights.', 'A refundable security deposit is taken at check-in.'],
    cancellationPolicy: 'Free cancellation up to 7 days before arrival.',
    maxCapacity: 90,
    workingDays: ALL_WEEK,
    leadTimeDays: 2,
    images: [
      'A bright apartment living room with sofas and city views',
      'An apartment kitchen and dining area',
      'A suite with a glass-walled bathroom and wide windows',
      'A bedroom with a tufted headboard and a gilt mirror',
    ],
    services: [
      {
        name: 'Studio',
        subtitle: '35 m² · kitchenette',
        description: 'A studio with a glass-walled bathroom and wide windows, for a couple staying a few nights.',
        pricingModel: 'ROOM_NIGHTS',
        capacity: 2,
        features: ['Kitchenette', 'Washer-dryer', 'Weekly cleaning'],
        photos: [3],
        specs: [
          ['Bedrooms', 'Studio'],
          ['Sleeps', '2'],
          ['Kitchen', 'Kitchenette'],
          ['Minimum stay', 'Two nights'],
        ],
        packages: [
          { name: 'Night', priceMinor: etb(4_200), unit: 'PER_ROOM_PER_NIGHT', capacity: 2, max: 20, includes: ['Kitchenette', 'Wi-Fi', 'Weekly cleaning'] },
        ],
        extras: [
          { name: 'Mid-stay cleaning', priceMinor: etb(600), unit: 'PER_ITEM', max: 30 },
          { name: 'Airport pickup', priceMinor: etb(1_500), unit: 'PER_ITEM', max: 30 },
        ],
      },
      {
        name: 'One-bedroom apartment',
        subtitle: '55 m² · full kitchen',
        description: 'A separate bedroom, a living room and a full kitchen — comfortable for a family of three for a week of celebrations.',
        pricingModel: 'ROOM_NIGHTS',
        capacity: 3,
        features: ['Full kitchen', 'Separate living room', 'Washer-dryer'],
        photos: [4, 2],
        specs: [
          ['Bedrooms', '1'],
          ['Sleeps', '3'],
          ['Kitchen', 'Full kitchen'],
          ['Minimum stay', 'Two nights'],
        ],
        packages: [
          { name: 'Night', priceMinor: etb(6_500), unit: 'PER_ROOM_PER_NIGHT', capacity: 3, max: 16, includes: ['Full kitchen', 'Wi-Fi', 'Weekly cleaning'] },
        ],
        extras: [
          { name: 'Mid-stay cleaning', priceMinor: etb(600), unit: 'PER_ITEM', max: 30 },
          { name: 'Airport pickup', priceMinor: etb(1_500), unit: 'PER_ITEM', max: 30 },
        ],
      },
      {
        name: 'Two-bedroom apartment',
        subtitle: '85 m² · two bathrooms',
        description: 'Two bedrooms, two bathrooms and a bright living room with city views, for families flying in together.',
        pricingModel: 'ROOM_NIGHTS',
        capacity: 5,
        features: ['Two bathrooms', 'City views', 'Full kitchen and dining table'],
        photos: [1, 2],
        specs: [
          ['Bedrooms', '2'],
          ['Sleeps', '5'],
          ['Kitchen', 'Full kitchen'],
          ['Minimum stay', 'Two nights'],
        ],
        packages: [
          { name: 'Night', priceMinor: etb(9_800), unit: 'PER_ROOM_PER_NIGHT', capacity: 5, max: 10, includes: ['Full kitchen', 'Two bathrooms', 'Wi-Fi', 'Weekly cleaning'] },
        ],
        extras: [
          { name: 'Mid-stay cleaning', priceMinor: etb(600), unit: 'PER_ITEM', max: 30 },
          { name: 'Airport pickup', priceMinor: etb(1_500), unit: 'PER_ITEM', max: 30 },
        ],
      },
    ],
    reviews: [
      { author: 'Bethlehem A.', rating: 5, title: 'Home from home', body: 'Our family cooked together every morning before the celebrations.', eventType: 'WEDDING' },
      { author: 'Dawit M.', rating: 4, title: 'Spacious and clean', body: 'Great value. The lift was slow at busy times.', eventType: 'CELEBRATION' },
    ],
  },

  // ── Entertainment ──────────────────────────────────────────────────────────────────────────
  {
    slug: 'velvet-groove-band',
    name: 'Velvet Groove Band',
    tagline: 'Ethio-jazz, soul and dance classics, played live',
    description:
      'A band that moves from candle-lit Ethio-jazz at dinner to a packed dance floor by midnight. Choose an acoustic trio, a five-piece, or the full line-up with horns, sound engineer and lights.',
    category: 'ENTERTAINMENT',
    featured: true,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Bishoftu', 'Adama', 'Hawassa'],
    tags: ['act:live-band', 'genre:jazz', 'genre:ethio-jazz', 'genre:afrobeat', 'genre:pop'],
    features: ['Own PA and lights', 'Playlist between sets', 'First-dance songs learned to order'],
    policies: [DEPOSIT, 'A hot meal for the band is requested on evenings over 4 hours.'],
    cancellationPolicy: 'Full refund up to 30 days before the event.',
    maxCapacity: null,
    workingDays: [0, 3, 4, 5, 6],
    leadTimeDays: 21,
    images: [
      "A band's drum kit, microphones and stage lights in a brick room",
      'A singer with a guitar under red stage light',
      'Saxophones on stage in warm light',
      'A trumpet player under stage lights',
    ],
    services: [
      {
        name: 'Live band',
        description: 'From an acoustic trio to a seven-piece with horns.',
        pricingModel: 'PACKAGE_TIERS',
        photos: [2],
        specs: [
          ['Line-up', 'Vocals, keys, guitar, bass, drums and horns'],
          ['Sets', 'Two or three 45-minute sets'],
          ['Sound', 'Own PA for up to 250 guests'],
        ],
        packages: [
          { name: 'Acoustic trio', priceMinor: etb(28_000), unit: 'PER_EVENT', includes: ['Vocals, guitar and keys', 'Two 45-minute sets', 'Own small PA'] },
          { name: 'Five-piece band', priceMinor: etb(55_000), unit: 'PER_EVENT', includes: ['Two 45-minute sets', 'Playlist between sets', 'Own PA and lights'] },
          { name: 'Seven-piece with horns', priceMinor: etb(85_000), unit: 'PER_EVENT', includes: ['Three 45-minute sets', 'Ethio-jazz and dance sets', 'Own PA, lights and sound engineer'] },
        ],
        extras: [
          { name: 'Extra 45-minute set', priceMinor: etb(9_000), unit: 'PER_ITEM', max: 2 },
          { name: 'First-dance song learned to order', priceMinor: etb(4_500), unit: 'PER_EVENT' },
        ],
      },
    ],
    reviews: [
      { author: 'Meron G.', rating: 5, title: 'Nobody sat down', body: 'From the first horn line to the last encore the floor was full.', eventType: 'WEDDING' },
      { author: 'Michael H.', rating: 5, title: 'Classy dinner set', body: 'The Ethio-jazz during dinner was exactly the atmosphere we wanted.', eventType: 'GALA' },
    ],
  },
  {
    slug: 'pulse-dj-collective',
    name: 'Pulse DJ Collective',
    tagline: 'DJs and bilingual MCs who read the room',
    description:
      'Resident club DJs who also know how to run a wedding: Amharic and English MCs, playlists planned with you, and sound and lighting for up to 150 guests included.',
    category: 'ENTERTAINMENT',
    featured: false,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Bishoftu', 'Adama'],
    tags: ['act:dj', 'act:mc', 'genre:afrobeat', 'genre:pop', 'genre:electronic'],
    features: ['Bilingual MC (Amharic and English)', 'Playlist planning call', 'Sound for up to 150 guests'],
    policies: [DEPOSIT, 'Overtime is agreed on the night and billed by the hour.'],
    cancellationPolicy: 'Full refund up to 14 days before the event.',
    maxCapacity: null,
    workingDays: ALL_WEEK,
    leadTimeDays: 7,
    images: [
      "A DJ's hand on a turntable in purple light",
      'A DJ mixing at the decks in green light',
      'A crowd dancing in a neon-lit hall',
      'Party guests silhouetted against bright lights',
    ],
    services: [
      {
        name: 'DJ sets',
        description: 'A DJ by the hour, or a DJ and MC for the whole evening.',
        pricingModel: 'TIME_BASED',
        photos: [2],
        specs: [['Sound', 'Speakers for up to 150 guests']],
        packages: [
          { name: 'DJ by the hour', priceMinor: etb(3_500), unit: 'PER_HOUR', min: 3, max: 10, includes: ['DJ and decks', 'Speakers for up to 150 guests', 'Playlist planning call'] },
          { name: 'DJ & MC evening', priceMinor: etb(32_000), unit: 'PER_EVENT', includes: ['DJ and bilingual MC', 'Up to 6 hours', 'Sound and dance-floor lighting'] },
        ],
        extras: [
          { name: 'Dance-floor lighting upgrade', priceMinor: etb(7_500), unit: 'PER_EVENT' },
          { name: 'Extra hour', priceMinor: etb(3_500), unit: 'PER_HOUR', max: 4 },
        ],
      },
    ],
    reviews: [
      { author: 'Nahom T.', rating: 5, title: 'Read the room perfectly', body: 'Moved from Ethio-jazz classics to afrobeats and kept every generation dancing.', eventType: 'BIRTHDAY' },
      { author: 'Selam W.', rating: 4, title: 'Great MC', body: 'Our MC switched languages effortlessly. Sound was a touch loud at dinner.', eventType: 'WEDDING' },
    ],
  },
  {
    slug: 'strings-and-keys-ensemble',
    name: 'Strings & Keys Ensemble',
    tagline: 'Classical music and dance for ceremonies and dinners',
    description:
      'Conservatory-trained musicians for the quieter moments: a solo violin as you walk down the aisle, a string quartet through dinner, and contemporary dancers for a show-stopping moment.',
    category: 'ENTERTAINMENT',
    featured: false,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Bishoftu'],
    tags: ['act:classical', 'act:dance', 'genre:classical'],
    features: ['Ceremony music arranged to order', 'Conservatory-trained players', 'Own music stands and lights'],
    policies: [DEPOSIT, 'Outdoor performances need shade and a level floor.'],
    cancellationPolicy: 'Full refund up to 21 days before the event.',
    maxCapacity: null,
    workingDays: ALL_WEEK,
    leadTimeDays: 14,
    images: ['A violinist playing in a softly lit room', 'Hands playing a piano', 'A violin resting on a pale wooden table', 'A dancer leaping in a yellow costume'],
    services: [
      {
        name: 'Ceremony & dinner music',
        description: 'Solo, quartet or quartet with piano.',
        pricingModel: 'PACKAGE_TIERS',
        photos: [1],
        specs: [['Repertoire', 'Classical, film and modern arrangements']],
        packages: [
          { name: 'Solo violin or piano', priceMinor: etb(12_000), unit: 'PER_EVENT', includes: ['Up to 2 hours', 'Ceremony music to order'] },
          { name: 'String quartet', priceMinor: etb(34_000), unit: 'PER_EVENT', includes: ['Up to 3 hours', 'Ceremony, signing and dinner sets'] },
          { name: 'Quartet and pianist', priceMinor: etb(46_000), unit: 'PER_EVENT', includes: ['Up to 4 hours', 'Ceremony, cocktails and dinner sets'] },
        ],
        extras: [{ name: 'Extra 30 minutes', priceMinor: etb(3_500), unit: 'PER_ITEM', max: 4 }],
      },
      {
        name: 'Dance performance',
        description: 'Contemporary dance, solo or a troupe of six.',
        pricingModel: 'PACKAGE_TIERS',
        photos: [4],
        specs: [['Floor', 'At least 6 m × 6 m']],
        packages: [
          { name: 'Solo piece', priceMinor: etb(9_000), unit: 'PER_EVENT', includes: ['One 8-minute performance'] },
          { name: 'Troupe of six', priceMinor: etb(26_000), unit: 'PER_EVENT', includes: ['Two performances', 'Choreography to your music'] },
        ],
      },
    ],
    reviews: [
      { author: 'Liya K.', rating: 5, title: 'Walked down the aisle in tears', body: 'Our quartet arranged our song beautifully.', eventType: 'WEDDING' },
      { author: 'Yonas B.', rating: 5, title: 'Stunning dancers', body: 'The troupe was the talk of our gala.', eventType: 'GALA' },
    ],
  },

  // ── Activities & Experiences ───────────────────────────────────────────────────────────────
  {
    slug: 'savanna-horizon-expeditions',
    name: 'Savanna Horizon Expeditions',
    tagline: 'Safaris and mountain hikes for wedding guests and teams',
    description:
      "Guided day safaris and overnight trips for groups, with 4×4 vehicles and driver-guides. A favourite for guests flying in for a wedding who want to see more of the country, and for teams on retreat.",
    category: 'ACTIVITIES_EXPERIENCES',
    featured: true,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Awash', 'Bale Mountains', 'Hawassa'],
    tags: ['activity:safari', 'activity:hiking', 'setting:outdoor'],
    features: ['4×4 vehicles with driver-guides', 'Park entry included', 'Groups of 4 to 40'],
    policies: [DEPOSIT, 'Routes may change with park conditions.'],
    cancellationPolicy: 'Full refund up to 14 days before departure.',
    maxCapacity: 40,
    workingDays: ALL_WEEK,
    leadTimeDays: 14,
    images: [
      'A safari vehicle in tall grass at sunset under acacia trees',
      'A lone acacia tree on the savanna at sunset',
      'Two hikers with backpacks on a mountain trail',
      'A valley of forests below snow-capped mountains',
    ],
    services: [
      {
        name: 'Group safari',
        description: 'A day or overnight safari with driver-guides.',
        pricingModel: 'PER_PERSON',
        photos: [1],
        specs: [
          ['Group size', '4 to 40 guests'],
          ['Vehicles', '4×4s with pop-up roofs'],
        ],
        packages: [
          { name: 'Day safari', priceMinor: etb(4_800), unit: 'PER_PERSON', min: 4, max: 40, includes: ['4×4 vehicles with driver-guides', 'Park entry', 'Picnic lunch'] },
          { name: 'Overnight safari', priceMinor: etb(11_500), unit: 'PER_PERSON', min: 4, max: 24, includes: ['4×4 vehicles with driver-guides', 'Park entry', 'One night in a lodge', 'Dinner and breakfast'] },
        ],
        extras: [{ name: 'Private vehicle for your group', priceMinor: etb(9_000), unit: 'PER_ITEM', max: 6 }],
      },
      {
        name: 'Guided hike',
        description: 'A half-day mountain hike with a guide.',
        pricingModel: 'PER_PERSON',
        photos: [3],
        specs: [['Difficulty', 'Moderate, about 10 km']],
        packages: [{ name: 'Half-day hike', priceMinor: etb(1_800), unit: 'PER_PERSON', min: 4, max: 30, includes: ['Mountain guide', 'Transport from Addis Ababa', 'Snacks and water'] }],
      },
    ],
    reviews: [
      { author: 'Michael H.', rating: 5, title: 'Highlight of the trip', body: 'Our overseas guests still talk about the sunset drive.', eventType: 'WEDDING' },
      { author: 'Sara L.', rating: 4, title: 'Great guides', body: 'Knowledgeable and patient. Long drive, so plan an early start.', eventType: 'CORPORATE' },
    ],
  },
  {
    slug: 'skyward-balloon-flights',
    name: 'Skyward Balloon Flights',
    tagline: 'Sunrise hot-air balloon flights for couples and groups',
    description:
      'Float over the countryside at sunrise and land to a celebration toast. Shared baskets for groups, or a private basket for two for a proposal or anniversary.',
    category: 'ACTIVITIES_EXPERIENCES',
    featured: false,
    city: 'Bishoftu',
    region: 'Oromia',
    serviceAreas: ['Bishoftu', 'Addis Ababa'],
    tags: ['activity:balloon', 'setting:outdoor'],
    features: ['Free rebooking if the weather cancels', 'Celebration toast on landing', 'Flight certificate'],
    policies: ['Payment in full confirms the flight.', 'Guests must be over 8 years old.'],
    cancellationPolicy: 'Full refund up to 7 days before; free rebooking for weather.',
    maxCapacity: 16,
    workingDays: [0, 5, 6],
    leadTimeDays: 10,
    images: [
      'Hot-air balloons rising into a clear blue sky',
      'Two travellers photographing balloons at dawn over rock formations',
      'Dozens of hot-air balloons in a blue sky',
    ],
    services: [
      {
        name: 'Sunrise flight',
        description: 'About an hour in the air, with a toast on landing.',
        pricingModel: 'PER_PERSON',
        photos: [1],
        specs: [
          ['In the air', 'About 1 hour'],
          ['Meeting time', '05:30'],
          ['Weather', 'Free rebooking if cancelled'],
        ],
        packages: [
          { name: 'Shared basket', priceMinor: etb(9_500), unit: 'PER_PERSON', min: 1, max: 16, includes: ['Flight of about an hour', 'Celebration toast on landing', 'Flight certificate'] },
          { name: 'Private basket for two', priceMinor: etb(32_000), unit: 'PER_EVENT', capacity: 2, includes: ['Private flight', 'Champagne breakfast', 'Photo package'] },
        ],
        extras: [{ name: 'Hotel pickup', priceMinor: etb(600), unit: 'PER_PERSON', max: 16 }],
      },
    ],
    reviews: [
      { author: 'Abel N.', rating: 5, title: 'She said yes in the air', body: 'The private basket was the perfect place to propose.', eventType: 'CELEBRATION' },
      { author: 'Ruth D.', rating: 4, title: 'Unforgettable', body: 'Rebooked once for wind, but worth the wait.', eventType: 'BIRTHDAY' },
    ],
  },
  {
    slug: 'harvest-and-hearth-tastings',
    name: 'Harvest & Hearth Tastings',
    tagline: 'Coffee ceremonies, cooking classes and tastings for groups',
    description:
      'Hands-on experiences for guests and teams: a traditional coffee ceremony with single-origin tastings, an Ethiopian cooking class with lunch you make together, or a guided wine tasting.',
    category: 'ACTIVITIES_EXPERIENCES',
    featured: false,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa'],
    tags: ['activity:tasting', 'activity:cooking', 'activity:coffee', 'setting:indoor'],
    features: ['Small groups with a host', 'Hosted at our studio or your venue', 'Vegetarian options'],
    policies: ['A 50 % deposit confirms the booking.', 'Final numbers 5 days before.'],
    cancellationPolicy: 'Full refund up to 7 days before the session.',
    maxCapacity: 60,
    workingDays: MON_SAT,
    leadTimeDays: 7,
    images: [
      'Friends cooking together in a home kitchen',
      'Glasses of red wine raised in a toast',
      'Two lattes and an espresso raised together',
      'A glass of red wine overlooking a vineyard',
      'Roasted coffee beans',
    ],
    services: [
      {
        name: 'Coffee ceremony & tasting',
        description: 'A traditional ceremony, a roasting demonstration and three single-origin tastings.',
        pricingModel: 'PER_PERSON',
        photos: [5],
        specs: [['Duration', 'About 90 minutes']],
        packages: [{ name: 'Coffee journey', priceMinor: etb(850), unit: 'PER_PERSON', min: 8, max: 60, includes: ['Traditional coffee ceremony', 'Three single-origin tastings', 'Roasting demonstration'] }],
        extras: [{ name: 'Take-home coffee (250 g)', priceMinor: etb(450), unit: 'PER_PERSON', max: 60 }],
      },
      {
        name: 'Cooking class',
        description: 'Cook three Ethiopian dishes with a chef, then sit down to lunch.',
        pricingModel: 'PER_PERSON',
        photos: [1],
        specs: [['Duration', 'About 3 hours']],
        packages: [{ name: 'Ethiopian cooking class', priceMinor: etb(2_200), unit: 'PER_PERSON', min: 6, max: 24, includes: ['Chef host', 'Market ingredients', 'Lunch you cook together'] }],
      },
      {
        name: 'Wine tasting',
        description: 'Six wines with a sommelier, with cheese and bread.',
        pricingModel: 'PER_PERSON',
        photos: [2],
        specs: [['Wines', 'Six, red and white']],
        packages: [{ name: 'Six-wine tasting', priceMinor: etb(1_900), unit: 'PER_PERSON', min: 8, max: 40, includes: ['Sommelier host', 'Six wines', 'Cheese and bread'] }],
      },
    ],
    reviews: [
      { author: 'Hanna T.', rating: 5, title: 'Perfect welcome for guests', body: 'The coffee ceremony was the warmest start to our wedding week.', eventType: 'WEDDING' },
      { author: 'Kidus F.', rating: 5, title: 'Great team day', body: 'Cooking together was the best team event we have done.', eventType: 'CORPORATE' },
    ],
  },

  // ── Other Services ─────────────────────────────────────────────────────────────────────────
  {
    slug: 'glow-bridal-beauty',
    name: 'Glow Bridal Beauty',
    tagline: 'Bridal hair and make-up that lasts from ceremony to last dance',
    description:
      'Make-up artists and hair stylists who come to you on the morning of the wedding. Every bridal booking starts with a trial, and Premium brides keep their artist for touch-ups until the reception.',
    category: 'OTHER_SERVICES',
    featured: true,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Bishoftu', 'Adama'],
    tags: ['service:makeup', 'service:hair'],
    features: ['Trial session included', 'Long-wear, photo-ready products', 'Artists come to you'],
    policies: ['A 50 % deposit confirms the booking.', 'Start times before 06:00 carry an early-call fee.'],
    cancellationPolicy: 'Deposit refunded up to 30 days before the wedding.',
    maxCapacity: null,
    workingDays: ALL_WEEK,
    leadTimeDays: 14,
    images: [
      'A make-up artist applying lip colour to a model',
      "A hairdresser blow-drying a client's hair",
      'Make-up products laid out on marble',
      'A hand holding an eyeshadow palette and brush',
    ],
    services: [
      {
        name: 'Bridal beauty',
        description: 'Hair and make-up for the bride, with a trial beforehand.',
        pricingModel: 'PACKAGE_TIERS',
        photos: [1],
        specs: [['Trial', 'Included in Standard and Premium']],
        packages: [
          { name: 'Basic', priceMinor: etb(6_500), unit: 'PER_EVENT', includes: ['Bridal make-up', 'Lashes'] },
          { name: 'Standard', priceMinor: etb(11_000), unit: 'PER_EVENT', includes: ['Trial session', 'Bridal hair and make-up', 'Touch-up kit'] },
          { name: 'Premium', priceMinor: etb(19_000), unit: 'PER_EVENT', includes: ['Trial session', 'Bridal hair and make-up', 'Artist stays for touch-ups until the reception', 'Second look for the evening'] },
        ],
        extras: [
          { name: 'Bridesmaid or family make-up', priceMinor: etb(2_200), unit: 'PER_PERSON', max: 12 },
          { name: 'Hair styling for guests', priceMinor: etb(1_800), unit: 'PER_PERSON', max: 12 },
        ],
      },
    ],
    reviews: [
      { author: 'Bethlehem A.', rating: 5, title: 'Flawless all night', body: 'Still perfect after twelve hours and a lot of dancing.', eventType: 'WEDDING' },
      { author: 'Selam W.', rating: 5, title: 'Calm mornings', body: 'Six of us were ready on time and relaxed.', eventType: 'WEDDING' },
    ],
  },
  {
    slug: 'inkwell-stationery-and-gifts',
    name: 'Inkwell Stationery & Gifts',
    tagline: 'Invitations and guest favours, designed and printed in Addis Ababa',
    description:
      'Bilingual invitation suites in Amharic and English, letterpress printing, and favour boxes filled with coffee and sweets. Designed with you, printed locally and delivered packed.',
    category: 'OTHER_SERVICES',
    featured: false,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa'],
    tags: ['service:stationery', 'service:favours'],
    features: ['Amharic and English text', 'Two rounds of design changes', 'Printed locally'],
    policies: ['Payment in full on approval of the final proof.'],
    cancellationPolicy: 'Orders can be cancelled free of charge until the proof is approved.',
    maxCapacity: null,
    workingDays: MON_SAT,
    leadTimeDays: 21,
    images: [
      'A fountain pen writing on lined paper',
      'A kraft-paper gift tied with a pink ribbon',
      'Black gift boxes tied with gold ribbons',
      'A pink gift box tied with gold ribbon on confetti',
    ],
    services: [
      {
        name: 'Invitations',
        description: 'Invitation suites with envelopes and RSVP cards.',
        pricingModel: 'ITEM_RENTAL',
        photos: [1],
        specs: [['Languages', 'Amharic and English']],
        packages: [
          { name: 'Printed invitation suite', priceMinor: etb(120), unit: 'PER_ITEM', min: 50, max: 1000, includes: ['Invitation, envelope and RSVP card', 'Two rounds of design changes', 'Amharic and English text'] },
          { name: 'Letterpress invitation suite', priceMinor: etb(280), unit: 'PER_ITEM', min: 50, max: 600, includes: ['Letterpress on cotton card', 'Lined envelope', 'Two rounds of design changes'] },
        ],
      },
      {
        name: 'Guest favours',
        description: 'Gift boxes with coffee and sweets, tied and tagged.',
        pricingModel: 'ITEM_RENTAL',
        photos: [3],
        specs: [['Contents', 'Coffee and sweets']],
        packages: [{ name: 'Coffee and sweets gift box', priceMinor: etb(350), unit: 'PER_ITEM', min: 30, max: 600, includes: ['Box, ribbon and name tag', 'Packed and delivered'] }],
      },
    ],
    reviews: [
      { author: 'Liya K.', rating: 5, title: 'Gorgeous invitations', body: 'Our grandparents loved having the Amharic text beautifully set.', eventType: 'WEDDING' },
      { author: 'Samuel A.', rating: 4, title: 'Lovely favours', body: 'Beautifully packed; delivery was a day later than planned.', eventType: 'CORPORATE' },
    ],
  },
  {
    slug: 'northstar-event-planning',
    name: 'Northstar Event Planning',
    tagline: 'Planners and on-the-day coordinators who keep everything on time',
    description:
      'From on-the-day coordination to full planning: vendor shortlists, budgets, guest lists and a run-of-show that keeps every supplier on schedule. Coordinators stay from setup to the final send-off.',
    category: 'OTHER_SERVICES',
    featured: false,
    city: 'Addis Ababa',
    region: 'Addis Ababa',
    serviceAreas: ['Addis Ababa', 'Bishoftu', 'Adama', 'Hawassa', 'Bahir Dar'],
    tags: ['service:planning', 'service:coordination'],
    features: ['Run-of-show for every supplier', 'Budget tracker', 'Coordinators from setup to send-off'],
    policies: [DEPOSIT, 'Travel outside Addis Ababa is charged at cost.'],
    cancellationPolicy: 'Full refund up to 60 days before the event; 50 % up to 30 days.',
    maxCapacity: null,
    workingDays: ALL_WEEK,
    leadTimeDays: 30,
    images: [
      'Planners around a table covered in sticky notes',
      'A speaker presenting to a small audience',
      'A packed event hall with a projection screen',
      'A crowd at an evening event under string lights',
    ],
    services: [
      {
        name: 'Planning & coordination',
        description: 'Three levels of support, from the day itself to the whole journey.',
        pricingModel: 'PACKAGE_TIERS',
        photos: [1],
        specs: [['On the day', 'Up to 12 hours']],
        packages: [
          { name: 'On-the-day coordination', priceMinor: etb(18_000), unit: 'PER_EVENT', includes: ['Planning meeting a month ahead', 'Run-of-show', 'Coordinator for 10 hours'] },
          { name: 'Partial planning', priceMinor: etb(45_000), unit: 'PER_EVENT', includes: ['Vendor shortlist and bookings', 'Budget tracker', 'Two coordinators on the day'] },
          { name: 'Full planning', priceMinor: etb(95_000), unit: 'PER_EVENT', includes: ['Unlimited planning meetings', 'Design and vendor management', 'Guest list and RSVPs', 'Three coordinators on the day'] },
        ],
        extras: [
          { name: 'Rehearsal coordination', priceMinor: etb(6_000), unit: 'PER_EVENT' },
          { name: 'Extra coordinator', priceMinor: etb(4_000), unit: 'PER_ITEM', max: 6 },
        ],
      },
    ],
    reviews: [
      { author: 'Dawit M.', rating: 5, title: 'We actually enjoyed our wedding', body: 'They handled every supplier so we could just be guests at our own party.', eventType: 'WEDDING' },
      { author: 'Meron G.', rating: 5, title: 'Conference ran like clockwork', body: 'Four hundred delegates, three days, no surprises.', eventType: 'CONFERENCE' },
    ],
  },
];
