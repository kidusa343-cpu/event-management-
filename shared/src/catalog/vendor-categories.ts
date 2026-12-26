/**
 * The vendor marketplace catalogue: categories, their URL slugs and their category-specific filters.
 * Shared by the API (to validate search filters) and the web app (to label and render them).
 * Venues are a separate marketplace and deliberately not a vendor category.
 */
export const VENDOR_CATEGORIES = [
  'FOOD_CATERING',
  'TRANSPORTATION',
  'DECORATION_SETUP',
  'PHOTOGRAPHY_MEDIA',
  'RENTALS_EQUIPMENT',
  'ACCOMMODATION',
  'ENTERTAINMENT',
  'ACTIVITIES_EXPERIENCES',
  'OTHER_SERVICES',
] as const;
export type VendorCategory = (typeof VENDOR_CATEGORIES)[number];

export interface FacetOption {
  value: string;
  label: string;
}

/** A filter group. Vendors carry matching tags as `key:value`. */
export interface Facet {
  key: string;
  label: string;
  options: readonly FacetOption[];
}

export interface VendorCategoryInfo {
  slug: string;
  label: string;
  /** What the capacity filter counts in this category, or null when capacity does not apply. */
  capacityLabel: string | null;
  facets: readonly Facet[];
  /** What one of a vendor's options is called in this category: [singular, plural]. */
  optionNoun: readonly [string, string];
}

const options = (...pairs: [string, string][]): FacetOption[] => pairs.map(([value, label]) => ({ value, label }));

export const VENDOR_CATEGORY_INFO: Readonly<Record<VendorCategory, VendorCategoryInfo>> = {
  FOOD_CATERING: {
    slug: 'food-catering',
    label: 'Food & Catering',
    capacityLabel: 'Guests',
    optionNoun: ['menu', 'menus'],
    facets: [
      {
        key: 'cuisine',
        label: 'Cuisine',
        options: options(['ethiopian', 'Ethiopian'], ['international', 'International'], ['mediterranean', 'Mediterranean'], ['grill', 'Grill'], ['pastry', 'Cakes & pastry']),
      },
      {
        key: 'service',
        label: 'Service style',
        options: options(['buffet', 'Buffet'], ['plated', 'Plated'], ['family-style', 'Family style'], ['live-station', 'Live stations'], ['dessert-table', 'Dessert table']),
      },
      {
        key: 'dietary',
        label: 'Dietary',
        options: options(['fasting', 'Fasting menu'], ['vegetarian', 'Vegetarian'], ['vegan', 'Vegan'], ['halal', 'Halal'], ['gluten-free', 'Gluten-free']),
      },
    ],
  },
  TRANSPORTATION: {
    slug: 'transportation',
    label: 'Transportation',
    capacityLabel: 'Passengers',
    optionNoun: ['vehicle', 'vehicles'],
    facets: [
      {
        key: 'vehicle',
        label: 'Vehicle',
        options: options(['luxury', 'Luxury sedan'], ['sports', 'Sports car'], ['suv', 'SUV & 4×4'], ['minibus', 'Minibus'], ['coach', 'Coach']),
      },
      {
        key: 'service',
        label: 'Service',
        options: options(['wedding-car', 'Wedding car'], ['airport-transfer', 'Airport transfer'], ['guest-shuttle', 'Guest shuttle'], ['chauffeur', 'Chauffeur by the hour'], ['road-trip', 'Out-of-town trips']),
      },
    ],
  },
  DECORATION_SETUP: {
    slug: 'decoration-setup',
    label: 'Decoration & Setup',
    capacityLabel: null,
    optionNoun: ['package', 'packages'],
    facets: [
      {
        key: 'service',
        label: 'Speciality',
        options: options(['florals', 'Florals'], ['lighting', 'Lighting'], ['balloons', 'Balloons'], ['draping', 'Draping'], ['table-styling', 'Table styling'], ['ceremony', 'Ceremony arches']),
      },
      {
        key: 'style',
        label: 'Style',
        options: options(['classic', 'Classic'], ['modern', 'Modern'], ['rustic', 'Rustic'], ['glamorous', 'Glamorous'], ['garden', 'Garden']),
      },
    ],
  },
  PHOTOGRAPHY_MEDIA: {
    slug: 'photography-media',
    label: 'Photography & Media',
    capacityLabel: null,
    optionNoun: ['package', 'packages'],
    facets: [
      {
        key: 'service',
        label: 'Service',
        options: options(['photography', 'Photography'], ['videography', 'Videography'], ['drone', 'Drone'], ['editing', 'Editing & films'], ['studio', 'Studio sessions']),
      },
      {
        key: 'style',
        label: 'Style',
        options: options(['documentary', 'Documentary'], ['editorial', 'Editorial'], ['cinematic', 'Cinematic']),
      },
    ],
  },
  RENTALS_EQUIPMENT: {
    slug: 'rentals-equipment',
    label: 'Rentals & Equipment',
    capacityLabel: null,
    optionNoun: ['item', 'items'],
    facets: [
      {
        key: 'equipment',
        label: 'Equipment',
        options: options(['sound', 'Sound'], ['lighting', 'Lighting'], ['staging', 'Staging'], ['projection', 'Projection'], ['furniture', 'Furniture'], ['tents', 'Tents & canopies']),
      },
      {
        key: 'delivery',
        label: 'Delivery',
        options: options(['delivery', 'Delivery available'], ['setup', 'Setup included'], ['technician', 'Technician on site']),
      },
    ],
  },
  ACCOMMODATION: {
    slug: 'accommodation',
    label: 'Accommodation',
    capacityLabel: 'Guests',
    optionNoun: ['room', 'rooms'],
    facets: [
      {
        key: 'type',
        label: 'Stay',
        options: options(['hotel', 'Hotel'], ['resort', 'Resort'], ['apartment', 'Serviced apartment']),
      },
      {
        key: 'amenity',
        label: 'Amenities',
        options: options(['pool', 'Pool'], ['spa', 'Spa'], ['breakfast', 'Breakfast'], ['airport-shuttle', 'Airport shuttle'], ['kitchen', 'Kitchen']),
      },
    ],
  },
  ENTERTAINMENT: {
    slug: 'entertainment',
    label: 'Entertainment',
    capacityLabel: null,
    optionNoun: ['performance', 'performances'],
    facets: [
      {
        key: 'act',
        label: 'Act',
        options: options(['live-band', 'Live band'], ['dj', 'DJ'], ['classical', 'Classical ensemble'], ['dance', 'Dance'], ['mc', 'MC & host']),
      },
      {
        key: 'genre',
        label: 'Sound',
        options: options(['jazz', 'Jazz'], ['ethio-jazz', 'Ethio-jazz'], ['afrobeat', 'Afrobeat'], ['pop', 'Pop'], ['electronic', 'Electronic'], ['classical', 'Classical']),
      },
    ],
  },
  ACTIVITIES_EXPERIENCES: {
    slug: 'activities-experiences',
    label: 'Activities & Experiences',
    capacityLabel: 'Guests',
    optionNoun: ['experience', 'experiences'],
    facets: [
      {
        key: 'activity',
        label: 'Experience',
        options: options(['safari', 'Safari'], ['balloon', 'Hot-air balloon'], ['hiking', 'Hiking'], ['tasting', 'Tastings'], ['cooking', 'Cooking class'], ['coffee', 'Coffee ceremony']),
      },
      {
        key: 'setting',
        label: 'Setting',
        options: options(['outdoor', 'Outdoor'], ['indoor', 'Indoor']),
      },
    ],
  },
  OTHER_SERVICES: {
    slug: 'other-services',
    label: 'Other Services',
    capacityLabel: null,
    optionNoun: ['service', 'services'],
    facets: [
      {
        key: 'service',
        label: 'Service',
        options: options(['makeup', 'Make-up'], ['hair', 'Hair'], ['stationery', 'Stationery'], ['favours', 'Favours & gifts'], ['planning', 'Planning'], ['coordination', 'On-the-day coordination']),
      },
    ],
  },
};

const BY_SLUG = new Map(VENDOR_CATEGORIES.map((c) => [VENDOR_CATEGORY_INFO[c].slug, c]));

export function vendorCategoryFromSlug(slug: string): VendorCategory | undefined {
  return BY_SLUG.get(slug);
}

const TAGS_BY_CATEGORY = new Map(
  VENDOR_CATEGORIES.map((c) => [c, new Set(VENDOR_CATEGORY_INFO[c].facets.flatMap((f) => f.options.map((o) => `${f.key}:${o.value}`)))]),
);
const ALL_TAGS = new Set(VENDOR_CATEGORIES.flatMap((c) => [...TAGS_BY_CATEGORY.get(c)!]));

/** Whether `key:value` is one of the category's filters (or, without a category, any category's). */
export function isKnownFacetTag(tag: string, category?: VendorCategory): boolean {
  return (category ? TAGS_BY_CATEGORY.get(category)! : ALL_TAGS).has(tag);
}

/** "vehicle" / "vehicles", "menu" / "menus"… for counts and headings. */
export function vendorOptionNoun(category: VendorCategory, count: number): string {
  const [one, many] = VENDOR_CATEGORY_INFO[category].optionNoun;
  return count === 1 ? one : many;
}
