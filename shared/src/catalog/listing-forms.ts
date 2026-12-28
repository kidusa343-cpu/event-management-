/**
 * What a business is asked when it lists a service. Every category sells differently — a vehicle has
 * seats and a day rate, a menu has a price per guest — so each form shows only its own fields, units
 * and suggestions. The API uses the same table to refuse units that make no sense for a category.
 */
import type { ExtraUnit, PriceUnit } from '../domain/vendor-pricing.js';
import type { PlanCategory } from './workspace.js';
import type { VendorCategory } from './vendor-categories.js';

type PricingModel = 'GUEST_TIERS' | 'VEHICLE_HIRE' | 'PACKAGE_TIERS' | 'ITEM_RENTAL' | 'TIME_BASED' | 'ROOM_NIGHTS' | 'PER_PERSON';

export interface ListingForm {
  /** One friendly line at the top of the form. */
  intro: string;
  pricingModel: PricingModel;
  /** Price units offered, the usual one first. */
  units: readonly PriceUnit[];
  extraUnits: readonly ExtraUnit[];
  /** Wording of one option (a vehicle, a menu, a room…). */
  option: {
    name: string;
    namePlaceholder: string;
    subtitle: string;
    subtitlePlaceholder: string;
    descriptionPlaceholder: string;
    /** Label of the option's own capacity, or null when it does not apply. */
    capacity: string | null;
  };
  /** Details worth telling customers, offered as one-tap rows. */
  specs: readonly { label: string; placeholder: string }[];
  /** Usual things a price includes. */
  includes: readonly string[];
  /** Usual additional services. */
  extras: readonly string[];
  features: readonly string[];
  /** Whether the business travels to the customer (asks for coverage areas). */
  travels: boolean;
}

export const LISTING_FORMS: Readonly<Record<VendorCategory, ListingForm>> = {
  FOOD_CATERING: {
    intro: 'Your menus, how you serve them and what each guest costs.',
    pricingModel: 'GUEST_TIERS',
    units: ['PER_PERSON', 'PER_EVENT'],
    extraUnits: ['PER_PERSON', 'PER_EVENT', 'PER_HOUR', 'PER_ITEM'],
    option: { name: 'Menu name', namePlaceholder: 'Wedding feast', subtitle: 'Style of service', subtitlePlaceholder: 'Buffet, three courses', descriptionPlaceholder: 'The dishes, how they are served and what makes this menu yours.', capacity: 'Most guests you can serve' },
    specs: [
      { label: 'Courses', placeholder: 'Three' },
      { label: 'Service style', placeholder: 'Buffet' },
      { label: 'Fasting menu', placeholder: 'Available' },
      { label: 'Staff', placeholder: 'One per 20 guests' },
      { label: 'Duration', placeholder: '4 hours' },
    ],
    includes: ['Service staff', 'Crockery and cutlery', 'Table linen', 'Soft drinks and water', 'Coffee ceremony', 'Set-up and clearing'],
    extras: ['Additional guest', 'Live cooking station', 'Wedding cake', 'Extra hour of service'],
    features: ['Tasting session', 'Custom menus', 'Fasting dishes', 'Halal kitchen', 'Children’s menu'],
    travels: true,
  },
  TRANSPORTATION: {
    intro: 'Add each vehicle on its own, so customers can compare them and you can manage each one’s calendar.',
    pricingModel: 'VEHICLE_HIRE',
    units: ['PER_DAY', 'PER_EVENT', 'PER_TRIP'],
    extraUnits: ['PER_EVENT', 'PER_ITEM'],
    option: { name: 'Vehicle', namePlaceholder: 'Mercedes-Benz S-Class', subtitle: 'Model or trim', subtitlePlaceholder: 'Long wheelbase, 2022', descriptionPlaceholder: 'Its condition, comfort and the occasions it suits best.', capacity: 'Passenger seats' },
    specs: [
      { label: 'Passengers', placeholder: '3' },
      { label: 'Luggage', placeholder: '2 large cases' },
      { label: 'Seats', placeholder: 'Leather' },
      { label: 'Air conditioning', placeholder: 'Front and rear' },
      { label: 'Daily distance', placeholder: '100 km included' },
    ],
    includes: ['Professional driver', 'Fuel', 'Bottled water', 'Ribbon and flowers', 'Waiting time', 'Parking and tolls'],
    extras: ['Extra stop', 'Floral decoration', 'Child seat', 'Second pick-up'],
    features: ['Uniformed chauffeurs', 'Insured vehicles', 'Airport pick-up', 'Out-of-town trips'],
    travels: true,
  },
  DECORATION_SETUP: {
    intro: 'The looks you create, from a single arch to a full room.',
    pricingModel: 'PACKAGE_TIERS',
    units: ['PER_EVENT', 'PER_ITEM'],
    extraUnits: ['PER_EVENT', 'PER_ITEM'],
    option: { name: 'Design or package', namePlaceholder: 'Garden ceremony', subtitle: 'Style', subtitlePlaceholder: 'Romantic, white and green', descriptionPlaceholder: 'The mood, the flowers and materials, and what guests will see.', capacity: null },
    specs: [
      { label: 'Guests', placeholder: 'Up to 200' },
      { label: 'Setup', placeholder: 'Morning of the event' },
      { label: 'Consultation', placeholder: 'One meeting' },
      { label: 'Flowers', placeholder: 'Fresh roses' },
    ],
    includes: ['Design consultation', 'Delivery', 'Set-up', 'Collection afterwards', 'Fresh flowers', 'Candles'],
    extras: ['Ceremony arch', 'Extra table centrepiece', 'Fairy-light ceiling', 'Bridal bouquet'],
    features: ['Mood board first', 'On-site team', 'Same-day set-up'],
    travels: true,
  },
  PHOTOGRAPHY_MEDIA: {
    intro: 'Your coverage, what you deliver and how soon.',
    pricingModel: 'TIME_BASED',
    units: ['PER_EVENT', 'PER_HOUR'],
    extraUnits: ['PER_EVENT', 'PER_HOUR', 'PER_ITEM'],
    option: { name: 'Coverage or package', namePlaceholder: 'Full-day wedding story', subtitle: 'Style', subtitlePlaceholder: 'Documentary photography', descriptionPlaceholder: 'How you work on the day and what the finished set feels like.', capacity: null },
    specs: [
      { label: 'Photographers', placeholder: '2' },
      { label: 'Edited photos', placeholder: '400+' },
      { label: 'Delivery', placeholder: 'Within 4 weeks' },
      { label: 'Resolution', placeholder: '4K' },
      { label: 'Duration', placeholder: '8 hours' },
    ],
    includes: ['Edited photos', 'Online gallery', 'Highlight film', 'Second photographer', 'Travel in the city'],
    extras: ['Printed album', 'Drone footage', 'Extra hour', 'Engagement session'],
    features: ['Online gallery', 'Backup equipment', 'Raw files on request'],
    travels: true,
  },
  RENTALS_EQUIPMENT: {
    intro: 'Each item you hire out, with its price per day and how it is delivered.',
    pricingModel: 'ITEM_RENTAL',
    units: ['PER_ITEM_PER_DAY', 'PER_DAY', 'PER_ITEM'],
    extraUnits: ['PER_ITEM', 'PER_EVENT', 'PER_HOUR'],
    option: { name: 'Item or set', namePlaceholder: 'Gold Chiavari chairs', subtitle: 'Specification', subtitlePlaceholder: 'Ivory cushions', descriptionPlaceholder: 'Condition, sizes and what it is best used for.', capacity: null },
    specs: [
      { label: 'Stock', placeholder: '300 pieces' },
      { label: 'Sizes', placeholder: '6 × 12 m' },
      { label: 'Delivery', placeholder: 'Within Addis Ababa' },
      { label: 'Setup', placeholder: 'Included' },
    ],
    includes: ['Delivery', 'Collection', 'Set-up', 'Technician on site', 'Cables and stands'],
    extras: ['Chair cover', 'Extra delivery', 'Overnight collection'],
    features: ['Delivery available', 'Set-up team', 'Spare equipment on site'],
    travels: true,
  },
  ACCOMMODATION: {
    intro: 'Each room type, how many it sleeps and its nightly rate.',
    pricingModel: 'ROOM_NIGHTS',
    units: ['PER_ROOM_PER_NIGHT', 'PER_EVENT'],
    extraUnits: ['PER_ITEM', 'PER_PERSON', 'PER_EVENT'],
    option: { name: 'Room type', namePlaceholder: 'Lake-view suite', subtitle: 'Bed and view', subtitlePlaceholder: 'King bed, balcony', descriptionPlaceholder: 'The room, its view and what guests find when they arrive.', capacity: 'Sleeps' },
    specs: [
      { label: 'Bed', placeholder: 'King' },
      { label: 'Size', placeholder: '42 m²' },
      { label: 'Check-in', placeholder: 'From 14:00' },
      { label: 'Minimum stay', placeholder: '1 night' },
      { label: 'Breakfast', placeholder: 'Included' },
    ],
    includes: ['Breakfast', 'Wi-Fi', 'Airport shuttle', 'Pool and gym', 'Late check-out'],
    extras: ['Extra bed', 'Airport transfer', 'Dinner for one'],
    features: ['24-hour reception', 'Free parking', 'Group rates', 'Family rooms'],
    travels: false,
  },
  ENTERTAINMENT: {
    intro: 'Your sets, your line-up and how long you play.',
    pricingModel: 'PACKAGE_TIERS',
    units: ['PER_EVENT', 'PER_HOUR'],
    extraUnits: ['PER_EVENT', 'PER_HOUR', 'PER_ITEM'],
    option: { name: 'Performance', namePlaceholder: 'Live band, evening set', subtitle: 'Line-up', subtitlePlaceholder: 'Seven-piece band', descriptionPlaceholder: 'The music, the energy and the kind of evening it suits.', capacity: null },
    specs: [
      { label: 'Line-up', placeholder: '7 musicians' },
      { label: 'Sets', placeholder: '2 × 60 minutes' },
      { label: 'Sound', placeholder: 'Own system' },
      { label: 'Repertoire', placeholder: 'Ethio-jazz and soul' },
    ],
    includes: ['Sound system', 'Stage lighting', 'Song requests', 'Set-up and sound check'],
    extras: ['Extra hour', 'First-dance song', 'MC for the evening'],
    features: ['Song requests', 'Own sound system', 'Daytime sound check'],
    travels: true,
  },
  ACTIVITIES_EXPERIENCES: {
    intro: 'What guests will do, for how long, and the price for each person.',
    pricingModel: 'PER_PERSON',
    units: ['PER_PERSON', 'PER_EVENT'],
    extraUnits: ['PER_PERSON', 'PER_ITEM', 'PER_EVENT'],
    option: { name: 'Experience', namePlaceholder: 'Sunrise balloon flight', subtitle: 'In short', subtitlePlaceholder: 'One hour over the Rift Valley', descriptionPlaceholder: 'How the day unfolds, from meeting point to farewell.', capacity: 'Largest group' },
    specs: [
      { label: 'Duration', placeholder: '3 hours' },
      { label: 'Group size', placeholder: '2–12 people' },
      { label: 'Difficulty', placeholder: 'Easy' },
      { label: 'Meeting time', placeholder: '05:30' },
    ],
    includes: ['Guide', 'Transport', 'Equipment', 'Snacks and drinks', 'Entrance fees'],
    extras: ['Private guide', 'Photo package', 'Hotel pick-up'],
    features: ['English-speaking guides', 'Private groups', 'Family friendly'],
    travels: true,
  },
  OTHER_SERVICES: {
    intro: 'Whatever you do to make the day work, described and priced your way.',
    pricingModel: 'PACKAGE_TIERS',
    units: ['PER_EVENT', 'PER_PERSON', 'PER_HOUR', 'PER_ITEM'],
    extraUnits: ['PER_PERSON', 'PER_EVENT', 'PER_ITEM', 'PER_HOUR'],
    option: { name: 'Service', namePlaceholder: 'Bridal make-up', subtitle: 'In short', subtitlePlaceholder: 'Trial and wedding day', descriptionPlaceholder: 'What you do, step by step, and what the customer receives.', capacity: null },
    specs: [
      { label: 'Duration', placeholder: '2 hours' },
      { label: 'Languages', placeholder: 'Amharic, English' },
      { label: 'On the day', placeholder: 'From 06:00' },
    ],
    includes: ['Consultation', 'All materials', 'Travel in the city', 'One revision'],
    extras: ['Additional person', 'Early start', 'Travel outside the city'],
    features: ['Free consultation', 'Works on site', 'Available at weekends'],
    travels: true,
  },
};

/** Usual booking conditions, offered as one-tap suggestions for every category. */
export const POLICY_SUGGESTIONS = [
  '30% deposit to confirm the date',
  'Balance due 7 days before the event',
  'Travel outside the city is charged separately',
  'Changes accepted up to 14 days before',
] as const;

export const VENUE_SUGGESTIONS = {
  facilities: ['Wi-Fi', 'Sound system', 'Stage', 'Bridal suite', 'Catering kitchen', 'Bar', 'Air conditioning', 'Projector and screen', 'Backup generator', 'Garden'],
  accessibility: ['Step-free entrance', 'Lift to all floors', 'Accessible restrooms', 'Reserved parking bays'],
  conditions: ['No confetti indoors', 'Music ends at 23:00', 'Outside catering by agreement', 'Decorations need approval'],
} as const;

/** Countries offered when listing, each with its time zone and usual currency (both can be changed). */
export const LISTING_COUNTRIES = [
  { name: 'Ethiopia', timezone: 'Africa/Addis_Ababa', currency: 'ETB' },
  { name: 'Kenya', timezone: 'Africa/Nairobi', currency: 'KES' },
  { name: 'Tanzania', timezone: 'Africa/Dar_es_Salaam', currency: 'USD' },
  { name: 'Uganda', timezone: 'Africa/Kampala', currency: 'USD' },
  { name: 'Rwanda', timezone: 'Africa/Kigali', currency: 'USD' },
  { name: 'Djibouti', timezone: 'Africa/Djibouti', currency: 'USD' },
  { name: 'Egypt', timezone: 'Africa/Cairo', currency: 'EGP' },
  { name: 'South Africa', timezone: 'Africa/Johannesburg', currency: 'ZAR' },
  { name: 'Nigeria', timezone: 'Africa/Lagos', currency: 'NGN' },
  { name: 'Ghana', timezone: 'Africa/Accra', currency: 'GHS' },
  { name: 'United Arab Emirates', timezone: 'Asia/Dubai', currency: 'AED' },
  { name: 'United Kingdom', timezone: 'Europe/London', currency: 'GBP' },
  { name: 'Austria', timezone: 'Europe/Vienna', currency: 'EUR' },
  { name: 'France', timezone: 'Europe/Paris', currency: 'EUR' },
  { name: 'Germany', timezone: 'Europe/Berlin', currency: 'EUR' },
  { name: 'Italy', timezone: 'Europe/Rome', currency: 'EUR' },
  { name: 'Spain', timezone: 'Europe/Madrid', currency: 'EUR' },
  { name: 'United States', timezone: 'America/New_York', currency: 'USD' },
] as const;

/** Currencies a listing can be priced in (all with two decimals, like every amount we store). */
export const LISTING_CURRENCIES = ['ETB', 'USD', 'EUR', 'GBP', 'KES', 'EGP', 'ZAR', 'NGN', 'GHS', 'AED'] as const;

/** The price units a listing category can use for its packages. */
export function unitsFor(category: PlanCategory): readonly PriceUnit[] {
  return category === 'VENUES' ? [] : LISTING_FORMS[category].units;
}
