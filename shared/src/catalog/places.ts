/**
 * Where listings can be: the countries offered to vendors and customers, and the cities suggested for
 * each. A place is always stored one way ("Milan", never "Milano" as well), so choosing a destination
 * finds every listing there.
 */

/** Each with its time zone and usual currency (both can be changed on a listing). */
export const LISTING_COUNTRIES = [
  { name: 'Ethiopia', timezone: 'Africa/Addis_Ababa', currency: 'ETB' },
  { name: 'Kenya', timezone: 'Africa/Nairobi', currency: 'KES' },
  { name: 'Tanzania', timezone: 'Africa/Dar_es_Salaam', currency: 'USD' },
  { name: 'Uganda', timezone: 'Africa/Kampala', currency: 'USD' },
  { name: 'Rwanda', timezone: 'Africa/Kigali', currency: 'USD' },
  { name: 'Djibouti', timezone: 'Africa/Djibouti', currency: 'USD' },
  { name: 'Egypt', timezone: 'Africa/Cairo', currency: 'EGP' },
  { name: 'Morocco', timezone: 'Africa/Casablanca', currency: 'EUR' },
  { name: 'South Africa', timezone: 'Africa/Johannesburg', currency: 'ZAR' },
  { name: 'Nigeria', timezone: 'Africa/Lagos', currency: 'NGN' },
  { name: 'Ghana', timezone: 'Africa/Accra', currency: 'GHS' },
  { name: 'United Arab Emirates', timezone: 'Asia/Dubai', currency: 'AED' },
  { name: 'United Kingdom', timezone: 'Europe/London', currency: 'GBP' },
  { name: 'Ireland', timezone: 'Europe/Dublin', currency: 'EUR' },
  { name: 'Austria', timezone: 'Europe/Vienna', currency: 'EUR' },
  { name: 'Belgium', timezone: 'Europe/Brussels', currency: 'EUR' },
  { name: 'Denmark', timezone: 'Europe/Copenhagen', currency: 'DKK' },
  { name: 'Finland', timezone: 'Europe/Helsinki', currency: 'EUR' },
  { name: 'France', timezone: 'Europe/Paris', currency: 'EUR' },
  { name: 'Germany', timezone: 'Europe/Berlin', currency: 'EUR' },
  { name: 'Greece', timezone: 'Europe/Athens', currency: 'EUR' },
  // Króna has no smaller unit, and every amount here has two decimals.
  { name: 'Iceland', timezone: 'Atlantic/Reykjavik', currency: 'EUR' },
  { name: 'Italy', timezone: 'Europe/Rome', currency: 'EUR' },
  { name: 'Netherlands', timezone: 'Europe/Amsterdam', currency: 'EUR' },
  { name: 'Norway', timezone: 'Europe/Oslo', currency: 'NOK' },
  { name: 'Portugal', timezone: 'Europe/Lisbon', currency: 'EUR' },
  { name: 'Spain', timezone: 'Europe/Madrid', currency: 'EUR' },
  { name: 'Sweden', timezone: 'Europe/Stockholm', currency: 'SEK' },
  { name: 'Switzerland', timezone: 'Europe/Zurich', currency: 'CHF' },
  { name: 'Turkey', timezone: 'Europe/Istanbul', currency: 'EUR' },
  { name: 'Indonesia', timezone: 'Asia/Makassar', currency: 'USD' },
  { name: 'Thailand', timezone: 'Asia/Bangkok', currency: 'USD' },
  { name: 'Canada', timezone: 'America/Toronto', currency: 'CAD' },
  { name: 'United States', timezone: 'America/New_York', currency: 'USD' },
] as const;
export type ListingCountry = (typeof LISTING_COUNTRIES)[number]['name'];
export const COUNTRY_NAMES = LISTING_COUNTRIES.map((c) => c.name) as [ListingCountry, ...ListingCountry[]];

/** Currencies a listing can be priced in (all with two decimals, like every amount we store). */
export const LISTING_CURRENCIES = ['ETB', 'USD', 'EUR', 'GBP', 'KES', 'EGP', 'ZAR', 'NGN', 'GHS', 'AED', 'NOK', 'SEK', 'DKK', 'CHF', 'CAD'] as const;

/** Suggested cities; vendors elsewhere type their own. */
export const COUNTRY_CITIES: Readonly<Record<ListingCountry, readonly string[]>> = {
  Ethiopia: ['Addis Ababa', 'Adama', 'Arba Minch', 'Axum', 'Bahir Dar', 'Bishoftu', 'Dire Dawa', 'Gondar', 'Hawassa', 'Jimma', 'Lalibela', 'Mekelle'],
  Kenya: ['Nairobi', 'Mombasa', 'Diani Beach', 'Kisumu', 'Naivasha', 'Nakuru'],
  Tanzania: ['Dar es Salaam', 'Arusha', 'Dodoma', 'Mwanza', 'Zanzibar City'],
  Uganda: ['Kampala', 'Entebbe', 'Jinja'],
  Rwanda: ['Kigali', 'Gisenyi', 'Musanze'],
  Djibouti: ['Djibouti City'],
  Egypt: ['Cairo', 'Alexandria', 'Hurghada', 'Luxor', 'Sharm El Sheikh'],
  Morocco: ['Marrakech', 'Agadir', 'Casablanca', 'Fez', 'Rabat', 'Tangier'],
  'South Africa': ['Cape Town', 'Durban', 'Johannesburg', 'Pretoria', 'Stellenbosch'],
  Nigeria: ['Lagos', 'Abuja', 'Ibadan', 'Port Harcourt'],
  Ghana: ['Accra', 'Kumasi', 'Takoradi'],
  'United Arab Emirates': ['Dubai', 'Abu Dhabi', 'Ras Al Khaimah', 'Sharjah'],
  'United Kingdom': ['London', 'Bath', 'Birmingham', 'Chipping Campden', 'Edinburgh', 'Glasgow', 'Liverpool', 'Manchester', 'Oxford'],
  Ireland: ['Dublin', 'Cork', 'Galway', 'Killarney'],
  Austria: ['Vienna', 'Graz', 'Hallstatt', 'Innsbruck', 'Salzburg'],
  Belgium: ['Brussels', 'Antwerp', 'Bruges', 'Ghent'],
  Denmark: ['Copenhagen', 'Aarhus', 'Odense'],
  Finland: ['Helsinki', 'Rovaniemi', 'Tampere', 'Turku'],
  France: ['Paris', 'Annecy', 'Bordeaux', 'Cannes', 'Lyon', 'Marseille', 'Nice', 'Strasbourg', 'Versailles'],
  Germany: ['Berlin', 'Cologne', 'Dresden', 'Frankfurt', 'Hamburg', 'Heidelberg', 'Munich'],
  Greece: ['Athens', 'Corfu', 'Heraklion', 'Mykonos', 'Santorini', 'Thessaloniki'],
  Iceland: ['Reykjavik', 'Akureyri', 'Grindavik', 'Hofn', 'Selfoss', 'Vik'],
  Italy: ['Rome', 'Amalfi', 'Bologna', 'Capri', 'Como', 'Florence', 'Genoa', 'Milan', 'Naples', 'Palermo', 'Positano', 'Siena', 'Sorrento', 'Turin', 'Venice', 'Verona'],
  Netherlands: ['Amsterdam', 'Rotterdam', 'The Hague', 'Utrecht'],
  Norway: ['Oslo', 'Alesund', 'Bergen', 'Geiranger', 'Lofoten', 'Stavanger', 'Tromsø', 'Trondheim'],
  Portugal: ['Lisbon', 'Cascais', 'Faro', 'Funchal', 'Porto', 'Sintra'],
  Spain: ['Madrid', 'Barcelona', 'Bilbao', 'Granada', 'Ibiza', 'Malaga', 'Marbella', 'Palma', 'Seville', 'Valencia'],
  Sweden: ['Stockholm', 'Gothenburg', 'Kiruna', 'Malmo', 'Uppsala'],
  Switzerland: ['Zurich', 'Basel', 'Bern', 'Geneva', 'Interlaken', 'Lucerne', 'Zermatt'],
  Turkey: ['Istanbul', 'Ankara', 'Antalya', 'Bodrum', 'Goreme', 'Izmir'],
  Indonesia: ['Jakarta', 'Bandung', 'Seminyak', 'Ubud', 'Uluwatu', 'Yogyakarta'],
  Thailand: ['Bangkok', 'Chiang Mai', 'Hua Hin', 'Koh Samui', 'Phuket'],
  Canada: ['Toronto', 'Banff', 'Montreal', 'Ottawa', 'Quebec City', 'Vancouver'],
  'United States': ['New York', 'Austin', 'Boston', 'Chicago', 'Las Vegas', 'Los Angeles', 'Miami', 'San Francisco', 'Seattle', 'Sonoma', 'Washington'],
};

/** Other names people use, for a suggested city. Accents and capitals need no entry. */
const OTHER_NAMES: Readonly<Record<string, string>> = {
  addis: 'Addis Ababa',
  'addis abeba': 'Addis Ababa',
  finfinne: 'Addis Ababa',
  awassa: 'Hawassa',
  roma: 'Rome',
  milano: 'Milan',
  firenze: 'Florence',
  venezia: 'Venice',
  napoli: 'Naples',
  torino: 'Turin',
  genova: 'Genoa',
  wien: 'Vienna',
  munchen: 'Munich',
  koln: 'Cologne',
  bruxelles: 'Brussels',
  brussel: 'Brussels',
  kobenhavn: 'Copenhagen',
  goteborg: 'Gothenburg',
  lisboa: 'Lisbon',
  sevilla: 'Seville',
  athina: 'Athens',
  geneve: 'Geneva',
  luzern: 'Lucerne',
  'new york city': 'New York',
  nyc: 'New York',
};

/** Capitals, accents and spaces do not make another place. */
const fold = (name: string) =>
  tidy(name)
    .replace(/[øØ]/g, 'o')
    .replace(/[æÆ]/g, 'ae')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
const tidy = (name: string) => name.trim().replace(/\s+/g, ' ');

const isListingCountry = (name: string): name is ListingCountry => Object.hasOwn(COUNTRY_CITIES, name);

/** The country as the list writes it; anything else only tidied. */
export function canonicalCountry(name: string): string {
  const wanted = fold(name);
  return COUNTRY_NAMES.find((c) => fold(c) === wanted) ?? tidy(name);
}

/** The city as it is stored: the suggested spelling when it is one of the country's cities, otherwise as typed, tidied. */
export function canonicalCity(country: string | undefined, city: string): string {
  const wanted = fold(city);
  const cities = country === undefined ? Object.values(COUNTRY_CITIES).flat() : isListingCountry(country) ? COUNTRY_CITIES[country] : [];
  const name = cities.find((c) => fold(c) === wanted) ?? OTHER_NAMES[wanted];
  return name !== undefined && cities.includes(name) ? name : tidy(city);
}
