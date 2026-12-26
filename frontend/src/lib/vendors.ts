import { VENDOR_CATEGORIES, VENDOR_CATEGORY_INFO, type ServicePricingModel, type VendorCategory } from '@event-platform/shared';
import { marketLinks } from './market-links';

/** How a category page lays out its signature services: a menu mosaic, a vehicle filmstrip, a portfolio wall or a catalogue grid. */
export type ShowcaseVariant = 'menu' | 'fleet' | 'portfolio' | 'catalogue';

export interface CategoryPresentation {
  eyebrow: string;
  title: string;
  lede: string;
  /** One-line description for the Explore hub. */
  blurb: string;
  showcase: { variant: ShowcaseVariant; eyebrow: string; title: string };
  /** Carousel band title. */
  featuredTitle: string;
}

export const CATEGORY_PRESENTATION: Readonly<Record<VendorCategory, CategoryPresentation>> = {
  FOOD_CATERING: {
    eyebrow: 'Food & catering',
    title: 'Feasts worth gathering for',
    lede: 'Caterers, chefs and pâtissiers, priced by how many guests you are feeding.',
    blurb: 'Feasts, canapés, cakes and live stations',
    showcase: { variant: 'menu', eyebrow: 'On the menu', title: 'Signature menus and tables' },
    featuredTitle: 'Kitchens our hosts return to',
  },
  TRANSPORTATION: {
    eyebrow: 'Transportation',
    title: 'Arrive the way you imagined',
    lede: 'Wedding cars, chauffeurs, guest shuttles and road trips, by vehicle, seats and trip.',
    blurb: 'Wedding cars, chauffeurs and shuttles',
    showcase: { variant: 'fleet', eyebrow: 'The fleet', title: 'Vehicles ready for the day' },
    featuredTitle: 'Drivers for the big entrance',
  },
  DECORATION_SETUP: {
    eyebrow: 'Decoration & setup',
    title: 'Rooms transformed, down to the last petal',
    lede: 'Florists, stylists and lighting designers, with Basic, Standard and Premium packages.',
    blurb: 'Florals, draping, lighting and styling',
    showcase: { variant: 'portfolio', eyebrow: 'Portfolio', title: 'Rooms they have dressed' },
    featuredTitle: 'Stylists with a signature look',
  },
  PHOTOGRAPHY_MEDIA: {
    eyebrow: 'Photography & media',
    title: 'Every moment, beautifully kept',
    lede: 'Photographers, filmmakers and drone crews, by the hour or for the whole event.',
    blurb: 'Photography, film and aerial coverage',
    showcase: { variant: 'portfolio', eyebrow: 'Portfolio', title: 'Work from recent events' },
    featuredTitle: 'Storytellers behind the lens',
  },
  RENTALS_EQUIPMENT: {
    eyebrow: 'Rentals & equipment',
    title: 'Everything the day needs to run',
    lede: 'Sound, lighting, staging, furniture and tents, per item or per day, delivered and set up.',
    blurb: 'Sound, staging, furniture and tents',
    showcase: { variant: 'catalogue', eyebrow: 'Catalogue', title: 'Equipment to hire' },
    featuredTitle: 'Rental houses that deliver',
  },
  ACCOMMODATION: {
    eyebrow: 'Accommodation',
    title: 'Somewhere lovely to stay',
    lede: 'Hotels, resorts and serviced apartments for your guests, priced per room and night.',
    blurb: 'Hotels, resorts and apartments for guests',
    showcase: { variant: 'fleet', eyebrow: 'Stays', title: 'Rooms and suites' },
    featuredTitle: 'Stays guests talk about',
  },
  ENTERTAINMENT: {
    eyebrow: 'Entertainment',
    title: 'Music that fills the floor',
    lede: 'Live bands, DJs, ensembles and MCs, by the set or for the night.',
    blurb: 'Live bands, DJs, ensembles and MCs',
    showcase: { variant: 'portfolio', eyebrow: 'On stage', title: 'Sets and performances' },
    featuredTitle: 'Acts that start the dancing',
  },
  ACTIVITIES_EXPERIENCES: {
    eyebrow: 'Activities & experiences',
    title: 'Days your guests will remember',
    lede: 'Safaris, balloon flights, hikes and tastings, priced per person or per group.',
    blurb: 'Safaris, balloon flights and tastings',
    showcase: { variant: 'menu', eyebrow: 'Experiences', title: 'Ways to spend the day' },
    featuredTitle: 'Experiences beyond the venue',
  },
  OTHER_SERVICES: {
    eyebrow: 'Other services',
    title: 'The finishing touches',
    lede: 'Beauty, stationery, favours and planners: the details that make the day yours.',
    blurb: 'Beauty, stationery, favours and planners',
    showcase: { variant: 'catalogue', eyebrow: 'Services', title: 'Details, taken care of' },
    featuredTitle: 'Specialists for the details',
  },
};

export interface ExploreEntry {
  key: 'VENUES' | VendorCategory;
  label: string;
  href: string;
  blurb: string;
}

/** The Explore hub: the venue marketplace first, then every vendor category. */
export function exploreEntries(base = ''): ExploreEntry[] {
  const links = marketLinks(base);
  return [
    { key: 'VENUES', label: 'Venues', href: links.venues, blurb: 'Ballrooms, rooftops, gardens and villas' },
    ...VENDOR_CATEGORIES.map((c) => ({ key: c, label: VENDOR_CATEGORY_INFO[c].label, href: links.category(c), blurb: CATEGORY_PRESENTATION[c].blurb })),
  ];
}

/** Wording of the package picker for each pricing model. */
export const PRICING_MODEL_COPY: Readonly<Record<ServicePricingModel, { choose: string; hint: string }>> = {
  GUEST_TIERS: { choose: 'Choose your guest count', hint: 'Each tier is priced for the number of guests shown.' },
  VEHICLE_HIRE: { choose: 'Choose how to hire it', hint: 'Every price is for this vehicle with its driver; passenger seats are shown for each.' },
  PACKAGE_TIERS: { choose: 'Choose a package', hint: 'Compare what each package includes.' },
  ITEM_RENTAL: { choose: 'Choose what to rent', hint: 'Set how many and for how many days.' },
  TIME_BASED: { choose: 'Choose your coverage', hint: 'Hourly or full-event, whichever suits your day.' },
  ROOM_NIGHTS: { choose: 'Choose your rate', hint: 'Set the number of rooms and nights.' },
  PER_PERSON: { choose: 'Choose an experience', hint: 'Priced per person; set how many are coming.' },
};
