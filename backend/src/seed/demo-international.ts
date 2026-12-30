/**
 * Sample listings abroad for local development: Italy, France, Norway and Iceland, in every category.
 *
 * Each one borrows the photos, options and house rules of a listing in demo-vendors.ts or demo-venues.ts
 * and gets its own name, place, words and local prices. Like those, the businesses are fictional and
 * flagged `isDemo`; prices are illustrative and belong to no real vendor. None is featured, so the
 * marketplace opens with the same recommendations as before until a destination is chosen.
 */
import { LISTING_COUNTRIES } from '@event-platform/shared';
import { DEMO_VENDORS, type DemoService, type DemoVendor } from './demo-vendors.js';
import { DEMO_VENUES, type DemoVenue } from './demo-venues.js';

type Country = 'Italy' | 'France' | 'Norway' | 'Iceland';

const LANGUAGE: Record<Country, string> = { Italy: 'Italian', France: 'French', Norway: 'Norwegian', Iceland: 'Icelandic' };

/** How the sample birr amounts read in the local currency; for illustration, not an exchange rate. */
const PRICE_LEVEL = { EUR: 0.045, NOK: 0.5 } as const;
type LocalCurrency = keyof typeof PRICE_LEVEL;

const localMoney = (country: Country) => {
  const { timezone, currency } = LISTING_COUNTRIES.find((c) => c.name === country)!;
  return { timezone, currency: currency as LocalCurrency };
};

/** A birr amount as a price somebody would print in the local currency. */
function localPrice(birrMinor: number, currency: LocalCurrency): number {
  const amount = birrMinor * PRICE_LEVEL[currency];
  const step = amount >= 100_000 ? 5_000 : amount >= 10_000 ? 500 : 50;
  return Math.max(step, Math.round(amount / step) * step);
}

interface VendorAbroad {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  country: Country;
  city: string;
  region: string;
  /** Other places it works in; its own city always counts. */
  alsoServes: string[];
  /** The listing whose photos and options it borrows… */
  from: string;
  /** …only these options, when not all… */
  options?: string[];
  /** …and which of its photos come first. */
  lead?: number[];
  tags?: string[];
  features?: string[];
  review: [author: string, rating: number, title: string, body: string];
}

function vendorAbroad({ from, options, lead = [], alsoServes, review, ...own }: VendorAbroad): DemoVendor {
  const source = DEMO_VENDORS.find((v) => v.slug === from)!;
  const { timezone, currency } = localMoney(own.country);
  /** Borrowed words, with what belongs to the original's home replaced. */
  const local = <T>(value: T): T =>
    JSON.parse(JSON.stringify(value).replaceAll('Addis Ababa', own.city).replaceAll('Ethio-jazz', 'Jazz').replaceAll('Amharic', LANGUAGE[own.country])) as T;
  const offered = source.services.filter((s) => !options || options.includes(s.name));
  // Lead photos, then the ones the options need, then the rest of the set when every option is offered.
  const photoNumbers = [...new Set([...lead, ...offered.flatMap((s) => s.photos ?? []), ...(options || lead.length ? [] : source.images.map((_, i) => i + 1))])];
  const services = offered.map((s): DemoService => ({
    ...local(s),
    ...(s.photos ? { photos: s.photos.map((n) => photoNumbers.indexOf(n) + 1) } : {}),
    packages: local(s.packages).map((p) => ({ ...p, priceMinor: localPrice(p.priceMinor, currency) })),
    ...(s.extras ? { extras: local(s.extras).map((e) => ({ ...e, priceMinor: localPrice(e.priceMinor, currency) })) } : {}),
  }));
  const [author, rating, title, body] = review;
  return {
    ...own,
    category: source.category,
    featured: false,
    timezone,
    currency,
    serviceAreas: [own.city, ...alsoServes],
    tags: own.tags ?? source.tags,
    features: own.features ?? local(source.features),
    policies: local(source.policies),
    cancellationPolicy: source.cancellationPolicy,
    maxCapacity: source.maxCapacity,
    workingDays: source.workingDays,
    leadTimeDays: source.leadTimeDays,
    photosFrom: from,
    photoNumbers,
    images: photoNumbers.map((n) => source.images[n - 1]!),
    services,
    reviews: [{ author, rating, title, body, eventType: 'WEDDING' }],
  };
}

const VENDORS_ABROAD: VendorAbroad[] = [
  // ── Italy ──────────────────────────────────────────────────────────────────────────────────
  {
    slug: 'tavola-verdemare', name: 'Tavola Verdemare', country: 'Italy', city: 'Milan', region: 'Lombardy', alsoServes: ['Como', 'Turin', 'Verona'],
    from: 'ember-and-salt-kitchen',
    tagline: 'Northern Italian menus cooked where you celebrate',
    description: 'A small brigade that cooks on site: risotto finished to order, grilled fish and seasonal vegetables. Plated dinners for long tables, or a live grill for an evening outdoors.',
    review: ['Giulia P.', 5, 'Our guests still talk about it', 'Every plate arrived hot, for a hundred and twenty people on a lawn.'],
  },
  {
    slug: 'vialetto-autisti', name: 'Vialetto Autisti', country: 'Italy', city: 'Milan', region: 'Lombardy', alsoServes: ['Como', 'Verona', 'Venice'],
    from: 'meridian-chauffeurs', options: ['Mercedes-Benz S-Class', 'Mercedes-Benz V-Class'], lead: [4, 3],
    tags: ['vehicle:luxury', 'service:wedding-car', 'service:chauffeur', 'service:airport-transfer'],
    tagline: 'Chauffeured cars between Milan and the lakes',
    description: 'Saloons and people carriers with chauffeurs who know the lake roads. Airport transfers for your guests, and a quiet car for the two of you on the day.',
    review: ['Tommaso R.', 5, 'On time at every stop', 'Three hotels, one villa, no waiting.'],
  },
  {
    slug: 'velo-e-luce', name: 'Velo e Luce', country: 'Italy', city: 'Florence', region: 'Tuscany', alsoServes: ['Siena', 'Bologna', 'Rome', 'Milan'],
    from: 'lumen-and-linen-events',
    tagline: 'Draping, candlelight and long Tuscan tables',
    description: 'Designers of ceremonies and receptions in villas, barns and cloisters. We bring the linen, the light and the chandeliers, and leave the room as we found it.',
    review: ['Beatrice L.', 5, 'The barn became a ballroom', 'They worked through the night before and it showed.'],
  },
  {
    slug: 'studio-oradoro', name: 'Studio Oradoro', country: 'Italy', city: 'Rome', region: 'Lazio', alsoServes: ['Naples', 'Amalfi', 'Positano', 'Florence', 'Milan'],
    from: 'golden-hour-studio',
    tagline: 'Wedding photography in the last light of the day',
    description: 'Two photographers, natural light and very little posing. We plan the day around the hour before sunset and deliver a full gallery you can print from.',
    review: ['Chiara M.', 5, 'They saw everything', 'Moments we had missed ourselves are in the album.'],
  },
  {
    slug: 'casa-arredo-feste', name: 'Casa Arredo Feste', country: 'Italy', city: 'Milan', region: 'Lombardy', alsoServes: ['Bologna', 'Turin', 'Como'],
    from: 'hearth-and-haven-furniture-hire',
    tagline: 'Lounge corners and dining chairs on hire',
    description: 'Upholstered chairs, armchairs and bar seating for receptions and product launches, delivered, set out to your plan and collected the next day.',
    review: ['Elena V.', 4, 'Spotless furniture', 'Everything arrived clean and on the hour we agreed.'],
  },
  {
    slug: 'palazzo-velluto-rooms', name: 'Palazzo Velluto Rooms', country: 'Italy', city: 'Florence', region: 'Tuscany', alsoServes: ['Siena'],
    from: 'acacia-crest-hotel', lead: [1, 2, 3],
    tagline: 'Forty rooms for wedding guests by the old town',
    description: 'High ceilings, velvet and quiet courtyards, ten minutes on foot from the cathedral square. We hold a block of rooms for your guests and take care of late arrivals.',
    review: ['Marta G.', 5, 'Every guest was looked after', 'Rooms were ready early for the family who travelled overnight.'],
  },
  {
    slug: 'quartetto-chiaravoce', name: 'Quartetto Chiaravoce', country: 'Italy', city: 'Venice', region: 'Veneto', alsoServes: ['Verona', 'Milan', 'Florence'],
    from: 'strings-and-keys-ensemble', options: ['Ceremony & dinner music'], lead: [1, 3, 2], tags: ['act:classical', 'genre:classical'],
    tagline: 'Strings and piano for ceremonies and dinners',
    description: 'A string quartet with a pianist, at home in churches, gardens and palazzi. Tell us the two pieces that matter to you and we arrange the rest around them.',
    review: ['Lorenzo B.', 5, 'The church fell silent', 'They arranged our song for four strings and nobody was ready for it.'],
  },
  {
    slug: 'colline-e-calici', name: 'Colline e Calici', country: 'Italy', city: 'Siena', region: 'Tuscany', alsoServes: ['Florence'],
    from: 'harvest-and-hearth-tastings', options: ['Wine tasting'], lead: [4], tags: ['activity:tasting', 'setting:indoor'],
    tagline: 'Hosted wine tastings among the vineyards',
    description: 'Six wines, cheese and bread with a sommelier who keeps it light. A good first evening for guests who have only just met.',
    review: ['Sofia D.', 5, 'The best way to start the weekend', 'By the third glass both families were one table.'],
  },
  {
    slug: 'atelier-bellaria', name: 'Atelier Bellaria', country: 'Italy', city: 'Milan', region: 'Lombardy', alsoServes: ['Como', 'Verona', 'Florence'],
    from: 'glow-bridal-beauty',
    tagline: 'Bridal make-up and hair at your hotel',
    description: 'Make-up artists and hairdressers who come to you, with a trial beforehand and products that last from the ceremony to the last dance.',
    review: ['Alessia T.', 5, 'I looked like myself', 'It was still perfect at two in the morning.'],
  },

  // ── France ─────────────────────────────────────────────────────────────────────────────────
  {
    slug: 'maison-meringueraie', name: 'Maison Meringueraie', country: 'France', city: 'Paris', region: 'Île-de-France', alsoServes: ['Versailles'],
    from: 'petal-and-crumb-patisserie',
    tagline: 'Wedding cakes and dessert tables from a Paris kitchen',
    description: 'Tiered cakes with real flowers, and dessert tables built around the fruit of the month. Every order starts with a tasting box of three flavours.',
    review: ['Camille R.', 5, 'As good as it looked', 'The table was empty before the dancing started.'],
  },
  {
    slug: 'berline-et-lumiere', name: 'Berline et Lumière', country: 'France', city: 'Paris', region: 'Île-de-France', alsoServes: ['Versailles'],
    from: 'meridian-chauffeurs', options: ['Mercedes-Benz S-Class', 'Mercedes-Benz V-Class'], lead: [3, 4],
    tagline: 'Chauffeured cars for a day in Paris',
    description: 'Discreet saloons and seven-seat people carriers with English-speaking chauffeurs, for arrivals, the ceremony and the last guests home.',
    review: ['Antoine D.', 5, 'Calm in the traffic', 'We crossed the city twice and never looked at a watch.'],
  },
  {
    slug: 'fleurs-de-verveine', name: 'Fleurs de Verveine', country: 'France', city: 'Paris', region: 'Île-de-France', alsoServes: ['Versailles', 'Lyon'],
    from: 'bloom-atelier',
    tagline: 'Loose, seasonal flowers for tables and bouquets',
    description: 'A florist who works with what is in season. Bridal flowers are tied on the morning; table arrangements follow your colours and are delivered to the venue.',
    review: ['Léa B.', 5, 'It smelled like a garden', 'Nothing stiff, nothing wired, just beautiful flowers.'],
  },
  {
    slug: 'films-de-lheure-claire', name: "Films de l'Heure Claire", country: 'France', city: 'Paris', region: 'Île-de-France', alsoServes: ['Nice', 'Cannes', 'Bordeaux', 'Lyon'],
    from: 'frame-and-motion-films', lead: [3],
    tagline: 'Wedding and event films with a light touch',
    description: 'Two camera operators, clean sound and an edit that lets people speak. A short film for the family and a longer one for you.',
    review: ['Hugo M.', 4, 'We cried, twice', 'The speeches are in there, word for word.'],
  },
  {
    slug: 'toiles-du-midi-location', name: 'Toiles du Midi', country: 'France', city: 'Nice', region: "Provence-Alpes-Côte d'Azur", alsoServes: ['Cannes', 'Marseille', 'Paris'],
    from: 'canopy-and-glow-outdoor-hire',
    tagline: 'Canopies and festoon light for evenings outdoors',
    description: 'Stretch canopies, marquees and strings of warm bulbs, put up by our own crew. Flooring and heaters are there when the evening turns cool.',
    review: ['Manon F.', 5, 'The rain did not matter', 'One hour before dinner it poured. Nobody noticed.'],
  },
  {
    slug: 'residence-canopee', name: 'Résidence Canopée', country: 'France', city: 'Paris', region: 'Île-de-France', alsoServes: ['Versailles'],
    from: 'juniper-serviced-apartments',
    tagline: 'Serviced apartments for families who stay a week',
    description: 'Studios to two-bedroom apartments with full kitchens and a washer-dryer: room for the family who arrives early and leaves late.',
    review: ['Inès K.', 5, 'Better than a hotel for us', 'Three generations, one kitchen table, a whole week.'],
  },
  {
    slug: 'orchestre-bleu-cobalt', name: 'Orchestre Bleu Cobalt', country: 'France', city: 'Paris', region: 'Île-de-France', alsoServes: ['Lyon', 'Nice', 'Cannes'],
    from: 'velvet-groove-band', tags: ['act:live-band', 'genre:jazz', 'genre:pop'],
    tagline: 'Jazz for the aperitif, a full floor by midnight',
    description: 'From an acoustic trio in the garden to seven musicians with horns. We bring our own sound and lights, and learn your first dance.',
    review: ['Paul S.', 5, 'Nobody sat down', 'They read the room perfectly from the first set.'],
  },
  {
    slug: 'ballons-du-lac-clair', name: 'Ballons du Lac Clair', country: 'France', city: 'Annecy', region: 'Auvergne-Rhône-Alpes', alsoServes: ['Lyon'],
    from: 'skyward-balloon-flights',
    tagline: 'Sunrise balloon flights above the lake',
    description: 'An hour in the air at first light, with a toast on landing. Share a basket with friends or keep one for the two of you.',
    review: ['Juliette C.', 5, 'Silence, then sunrise', 'The morning after the wedding, and the best part of it.'],
  },
  {
    slug: 'papeterie-mirabeline', name: 'Papeterie Mirabeline', country: 'France', city: 'Paris', region: 'Île-de-France', alsoServes: ['Lyon', 'Bordeaux'],
    from: 'inkwell-stationery-and-gifts', options: ['Invitations'], lead: [1, 2], tags: ['service:stationery'],
    tagline: 'Letterpress invitations, written for you',
    description: 'Invitations, menus and place cards on heavy cotton paper. We write the text with you, in two languages when your families need them.',
    review: ['Claire N.', 5, 'People kept them', 'Half our guests have the invitation on a shelf.'],
  },

  // ── Norway ─────────────────────────────────────────────────────────────────────────────────
  {
    slug: 'fjordglo-kjokken', name: 'Fjordglo Kjøkken', country: 'Norway', city: 'Bergen', region: 'Vestland', alsoServes: ['Stavanger', 'Geiranger', 'Oslo'],
    from: 'ember-and-salt-kitchen', lead: [4],
    tagline: 'Fish, fire and dinners by the water',
    description: 'Chefs who cook what the coast gives that week. Plated dinners for a long table or a grill at the water’s edge, with vegetarian menus that are nobody’s second choice.',
    review: ['Ingrid S.', 5, 'Dinner with a view of the boats', 'The grilled fish was the best we have had.'],
  },
  {
    slug: 'nordveg-turbusser', name: 'Nordveg Turbusser', country: 'Norway', city: 'Oslo', region: 'Oslo', alsoServes: ['Bergen', 'Geiranger', 'Trondheim'],
    from: 'highland-coach-lines',
    tagline: 'Minibuses and coaches for guests, whatever the road',
    description: 'Twelve to forty-nine seats with drivers used to mountain passes and ferries. Shuttles from the airport, and round trips when the venue is a fjord away.',
    review: ['Henrik A.', 5, 'Everybody arrived together', 'Forty guests, two ferries and a driver who smiled all day.'],
  },
  {
    slug: 'lysning-eventdesign', name: 'Lysning Eventdesign', country: 'Norway', city: 'Oslo', region: 'Oslo', alsoServes: ['Bergen', 'Trondheim', 'Stavanger'],
    from: 'gala-light-and-balloon-studio', lead: [4, 2],
    tagline: 'Soft light and white fabric for long Nordic evenings',
    description: 'Mood lighting, draping and balloon work for rooms of every size. We plan the light around the hour, because in June it never gets dark.',
    review: ['Maren H.', 4, 'The light did it', 'A plain hall felt like somewhere else entirely.'],
  },
  {
    slug: 'havorn-luftfoto', name: 'Havørn Luftfoto', country: 'Norway', city: 'Bergen', region: 'Vestland', alsoServes: ['Alesund', 'Geiranger', 'Lofoten', 'Oslo'],
    from: 'skyline-aerial-media', lead: [2, 3],
    tagline: 'Your day from above the fjord',
    description: 'Licensed drone pilots filming ceremonies, arrivals by boat and the mountains around them. Flights are planned with the venue and the weather.',
    review: ['Sindre L.', 5, 'The shot from the boat', 'We had no idea how small we looked out there. Wonderful.'],
  },
  {
    slug: 'klangrom-sceneutleie', name: 'Klangrom Sceneutleie', country: 'Norway', city: 'Oslo', region: 'Oslo', alsoServes: ['Bergen', 'Trondheim', 'Stavanger'],
    from: 'stagecraft-av-rentals',
    tagline: 'Sound, stage and screens with technicians',
    description: 'Speech systems for a dinner, a full rig for a conference. Our technicians set up, run the evening and pack down, so nobody in your party touches a cable.',
    review: ['Astrid J.', 5, 'Every word was clear', 'Two hundred delegates and not one microphone problem.'],
  },
  {
    slug: 'havneglott-leiligheter', name: 'Havnegløtt Leiligheter', country: 'Norway', city: 'Bergen', region: 'Vestland', alsoServes: [],
    from: 'juniper-serviced-apartments', lead: [4],
    tagline: 'Apartments a short walk from the harbour',
    description: 'Bright apartments with proper kitchens for guests who come a long way and want to stay a while. Keys are ready at any hour.',
    review: ['Kari N.', 5, 'Home for five days', 'Warm, quiet and close to everything.'],
  },
  {
    slug: 'midnattsglimt-dj', name: 'Midnattsglimt DJ', country: 'Norway', city: 'Oslo', region: 'Oslo', alsoServes: ['Bergen', 'Trondheim', 'Tromsø'],
    from: 'pulse-dj-collective', tags: ['act:dj', 'act:mc', 'genre:pop', 'genre:electronic'],
    tagline: 'DJs and hosts who keep the floor full',
    description: 'A planning call, a playlist that is really yours, and a host who moves the evening along in two languages.',
    review: ['Jonas E.', 5, 'The dance floor never emptied', 'Grandparents included.'],
  },
  {
    slug: 'topptur-lag', name: 'Topptur Lag', country: 'Norway', city: 'Tromsø', region: 'Troms', alsoServes: ['Lofoten'],
    from: 'savanna-horizon-expeditions', options: ['Guided hike'], lead: [4, 3], tags: ['activity:hiking', 'setting:outdoor'],
    features: ['Certified mountain guides', 'Routes for beginners and strong walkers', 'Groups of 4 to 40'],
    tagline: 'Guided walks above the fjord for your group',
    description: 'Half a day outdoors with a mountain guide who sets a pace everybody enjoys. A clear head before the wedding, or the reason to stay one day longer.',
    review: ['Nora B.', 5, 'The whole family made it', 'Our guide found a route for ages eight to seventy.'],
  },
  {
    slug: 'solbakkelia-planlegging', name: 'Solbakkelia Planlegging', country: 'Norway', city: 'Oslo', region: 'Oslo', alsoServes: ['Bergen', 'Geiranger', 'Alesund', 'Trondheim'],
    from: 'northstar-event-planning',
    tagline: 'Planners for weddings far from home',
    description: 'We plan in Norway for couples who live elsewhere: one contact, one budget, and somebody on site from the first delivery to the last goodbye.',
    review: ['Emilie T.', 5, 'We landed and it was all there', 'Planned from another continent without one bad surprise.'],
  },

  // ── Iceland ────────────────────────────────────────────────────────────────────────────────
  {
    slug: 'hafrun-eldhus', name: 'Hafrún Eldhús', country: 'Iceland', city: 'Reykjavik', region: 'Capital Region', alsoServes: ['Selfoss', 'Vik', 'Grindavik'],
    from: 'ember-and-salt-kitchen', options: ["Chef's plated dinner"], lead: [4, 5],
    tagline: 'Icelandic seafood menus for small and long tables',
    description: 'Three or five courses from the harbour and the greenhouse, cooked on site. We bring the kitchen, also where there is none.',
    review: ['Sigrún H.', 5, 'In a field, in the wind, perfect', 'Five courses out of a tent. We do not know how.'],
  },
  {
    slug: 'hraunleid-jeppar', name: 'Hraunleið Jeppar', country: 'Iceland', city: 'Reykjavik', region: 'Capital Region', alsoServes: ['Selfoss', 'Vik', 'Hofn', 'Akureyri'],
    from: 'summit-4x4-hire', lead: [3, 2],
    tagline: '4×4s with drivers for the south coast and beyond',
    description: 'Seven-seat 4×4s with drivers who know the gravel roads and read the weather. By the day, for the ceremony by the sea, or from the airport to the door.',
    review: ['Aron K.', 5, 'We went where the bus cannot', 'He found us a waterfall with nobody else there.'],
  },
  {
    slug: 'hraun-og-blom', name: 'Hraun og Blóm', country: 'Iceland', city: 'Reykjavik', region: 'Capital Region', alsoServes: ['Selfoss', 'Vik'],
    from: 'bloom-atelier', lead: [3],
    tagline: 'Wildflowers and quiet colours for ceremonies outdoors',
    description: 'Bouquets and table flowers that hold up to the wind. Grown in Icelandic greenhouses where we can, and tied on the morning.',
    review: ['Lilja R.', 5, 'They survived the storm', 'And so did the photographs. Thank you.'],
  },
  {
    slug: 'svartisandur-myndir', name: 'Svartisandur Myndir', country: 'Iceland', city: 'Vik', region: 'Southern Region', alsoServes: ['Reykjavik', 'Hofn', 'Selfoss'],
    from: 'golden-hour-studio', lead: [2],
    tagline: 'Weddings and elopements by the sea',
    description: 'Photographers for couples who come for the landscape. We know the light, the tides and a second place for when the first one is in cloud.',
    review: ['Freyja M.', 5, 'Just us and the sea', 'Two people, one veil, and pictures we will keep for ever.'],
  },
  {
    slug: 'nordurtjold-leiga', name: 'Norðurtjöld Leiga', country: 'Iceland', city: 'Selfoss', region: 'Southern Region', alsoServes: ['Reykjavik', 'Vik'],
    from: 'canopy-and-glow-outdoor-hire', lead: [3],
    tagline: 'Wind-rated tents, floors and heaters',
    description: 'Marquees and bell tents anchored for Icelandic weather, with wooden floors, heaters and warm light. Our crew stays until the last peg is in.',
    review: ['Baldur Ó.', 4, 'Solid as a house', 'It blew all night and the candles did not move.'],
  },
  {
    slug: 'kyrrdarbaer-hotel', name: 'Kyrrðarbær Hotel', country: 'Iceland', city: 'Akureyri', region: 'Northeastern Region', alsoServes: [],
    from: 'acacia-crest-hotel', options: ['Superior double', 'Deluxe king'], lead: [2], tags: ['type:hotel', 'amenity:breakfast', 'amenity:airport-shuttle'],
    features: ['Group rate from 5 rooms', 'Breakfast included', 'Airport shuttle on arrival', 'Wake-up call for northern lights'],
    tagline: 'A calm hotel in the north for you and your guests',
    description: 'Quiet rooms, a long breakfast and somebody at the desk who will wake you when the sky turns green. We hold rooms for groups of five and more.',
    review: ['Hekla J.', 5, 'They woke us at two', 'Northern lights in slippers. Our guests loved it.'],
  },
  {
    slug: 'kvoldsol-strengir', name: 'Kvöldsól Strengir', country: 'Iceland', city: 'Reykjavik', region: 'Capital Region', alsoServes: ['Selfoss', 'Vik', 'Akureyri'],
    from: 'strings-and-keys-ensemble', options: ['Ceremony & dinner music'], lead: [3, 1], tags: ['act:classical', 'genre:classical'],
    tagline: 'A violin, a quartet, a piano',
    description: 'Musicians for ceremonies in small churches and big landscapes, and for the dinner afterwards. Classical, film music and the song only you two know.',
    review: ['Katrín E.', 5, 'Goosebumps', 'One violin on a black beach was all we needed.'],
  },
  {
    slug: 'jokulspor-ferdir', name: 'Jökulspor Ferðir', country: 'Iceland', city: 'Hofn', region: 'Eastern Region', alsoServes: ['Vik'],
    from: 'savanna-horizon-expeditions', options: ['Guided hike'], lead: [3, 4], tags: ['activity:hiking', 'setting:outdoor'],
    features: ['Certified mountain guides', 'Warm layers to borrow', 'Groups of 4 to 40'],
    tagline: 'Half-day walks with a guide who knows the ice',
    description: 'A moderate walk with a certified guide, good boots and something warm to drink at the top. For groups of friends, families and teams.',
    review: ['Magnús P.', 5, 'A day everybody shared', 'The team talks about this walk more than about the conference.'],
  },
  {
    slug: 'silkisnerting', name: 'Silkisnerting', country: 'Iceland', city: 'Reykjavik', region: 'Capital Region', alsoServes: ['Selfoss', 'Vik'],
    from: 'glow-bridal-beauty', lead: [3],
    tagline: 'Bridal make-up and hair that stands up to the weather',
    description: 'A trial, an early start and products that last through wind and happy tears. We come to your hotel, cabin or camper van.',
    review: ['Birta S.', 5, 'Not one hair moved', 'And we were married next to a waterfall.'],
  },
];

export const INTERNATIONAL_VENDORS: DemoVendor[] = VENDORS_ABROAD.map(vendorAbroad);

interface VenueAbroad extends Pick<DemoVenue, 'slug' | 'name' | 'tagline' | 'description' | 'category' | 'address' | 'city' | 'region' | 'hourlyRateMinor' | 'taxBasisPoints' | 'images'> {
  country: Country;
  /** The venue whose photos, spaces, hours and conditions it borrows. */
  from: string;
  photoNumbers?: number[];
  facilities?: string[];
  spaces?: DemoVenue['spaces'];
  parking?: DemoVenue['parking'];
  review: VendorAbroad['review'];
}

function venueAbroad({ from, review, ...own }: VenueAbroad): DemoVenue {
  const source = DEMO_VENUES.find((v) => v.slug === from)!;
  const { timezone, currency } = localMoney(own.country);
  const [author, rating, title, body] = review;
  // Fixed fees follow the venue's own hourly rate, so they fit its currency too.
  const scale = own.hourlyRateMinor / source.hourlyRateMinor;
  return {
    ...source,
    ...own,
    featured: false,
    timezone,
    currency,
    photosFrom: from,
    fees: source.fees.map((f) => ('fixedMinor' in f ? { ...f, fixedMinor: Math.round((f.fixedMinor * scale) / 5_000) * 5_000 } : f)),
    reviews: [{ author, rating, title, body, eventType: 'WEDDING' }],
  };
}

const VENUES_ABROAD: VenueAbroad[] = [
  {
    slug: 'officina-dei-tigli', name: 'Officina dei Tigli', country: 'Italy', city: 'Milan', region: 'Lombardy', address: 'Via dei Tigli 14',
    from: 'the-foundry-hall', category: 'LOFT', hourlyRateMinor: 58_000, taxBasisPoints: 2200,
    tagline: 'Brick, steel and long tables in a Milan workshop',
    description: 'A former workshop with exposed brick, a mezzanine and a covered roof terrace. It takes a fashion launch on Thursday and a wedding dinner on Saturday.',
    images: ['Industrial loft hall with mezzanine and dining tables', 'Bar with chalkboard menu', 'Rooftop canopy dressed for a banquet'],
    review: ['Federica Z.', 5, 'Milan, but warm', 'Raw walls, soft light and a team that thinks with you.'],
  },
  {
    slug: 'villa-belcanto-lago', name: 'Villa Belcanto', country: 'Italy', city: 'Como', region: 'Lombardy', address: 'Via del Lago 27',
    from: 'villa-serena', category: 'VILLA', hourlyRateMinor: 62_000, taxBasisPoints: 2200,
    tagline: 'A private villa for a weekend near the lake',
    description: 'White terraces around a long pool, with glass doors that open the house to the garden. Yours alone from the first aperitivo to breakfast the next day.',
    images: ['Modern white villa with infinity pool', 'Villa terraces above the pool', 'Glass-fronted villa beside the pool', 'Two-storey villa with pool and palms'],
    review: ['Valentina C.', 5, 'We did not want to leave', 'Dinner outside, dancing inside, a swim at sunrise.'],
  },
  {
    slug: 'salon-vendemiaire', name: 'Salon Vendémiaire', country: 'France', city: 'Paris', region: 'Île-de-France', address: '31 Rue des Tilleuls',
    from: 'grand-aurelia-ballroom', category: 'BALLROOM', hourlyRateMinor: 135_000, taxBasisPoints: 2000,
    tagline: 'Chandeliers and a sprung floor in the heart of Paris',
    description: 'A ballroom of mirrors and crystal with its own banqueting kitchen. Built for dinners that end with dancing, and for entrances people remember.',
    images: ['A ballroom set for a banquet under chandeliers', 'Banquet table with floral centrepiece and glassware', 'Long reception table dressed with flowers', 'Table setting with candles and flowers'],
    review: ['Élodie V.', 5, 'The doors opened and people gasped', 'Exactly the evening we had imagined.'],
  },
  {
    slug: 'hotel-des-palmes-claires', name: 'Hôtel des Palmes Claires', country: 'France', city: 'Nice', region: "Provence-Alpes-Côte d'Azur", address: '8 Avenue des Pins',
    from: 'lumiere-hotel', category: 'HOTEL', hourlyRateMinor: 88_000, taxBasisPoints: 2000,
    tagline: 'Palm courtyards and warm evenings on the Riviera',
    description: 'A hotel built around its pools, with a courtyard for dinner under palms and a ballroom for when the night gets late. Guests sleep upstairs.',
    images: ['Hotel pool courtyard lit at dusk', 'Palm-lined reflecting pool at sunset', 'Hotel tower above tropical gardens and pool'],
    spaces: [
      { name: 'Palm Courtyard', setting: 'OUTDOOR', areaSqm: 1200, standing: 600, banquet: 500, theatre: 550 },
      { name: 'Riviera Ballroom', setting: 'INDOOR', areaSqm: 700, ceilingHeightM: 7, banquet: 420, theatre: 600, classroom: 300 },
    ],
    review: ['Romain G.', 4, 'Easy for everybody', 'One place for the party, the beds and the late breakfast.'],
  },
  {
    slug: 'elvebredden-verksted', name: 'Elvebredden Verksted', country: 'Norway', city: 'Oslo', region: 'Oslo', address: 'Elveveien 19',
    from: 'the-foundry-hall', category: 'LOFT', hourlyRateMinor: 690_000, taxBasisPoints: 2500, photoNumbers: [3, 1, 2],
    tagline: 'A riverside workshop turned dining hall',
    description: 'Steel trusses, tall windows and a covered roof terrace by the river. Flexible enough for a conference by day and a long-table dinner the same evening.',
    images: ['Rooftop canopy dressed for a banquet', 'Industrial loft hall with mezzanine and dining tables', 'Bar with chalkboard menu'],
    review: ['Silje O.', 5, 'Light until eleven', 'A summer evening on that roof is hard to beat.'],
  },
  {
    slug: 'granlia-fjordhus', name: 'Granlia Fjordhus', country: 'Norway', city: 'Bergen', region: 'Vestland', address: 'Granliveien 6',
    from: 'cedar-house', category: 'VILLA', hourlyRateMinor: 360_000, taxBasisPoints: 2500,
    tagline: 'A timber house for small weddings in the west',
    description: 'Glass, timber and a fireplace, with a lawn for the ceremony. Made for the forty people you really want there.',
    images: ['Timber and glass house under an old tree at dusk', 'Bright lounge with sofas and fireplace', 'Lawn beside the house'],
    review: ['Oda W.', 5, 'Small and exactly right', 'We ate by the fire while it rained outside. Perfect.'],
  },
  {
    slug: 'solarlag-salur', name: 'Sólarlag Salur', country: 'Iceland', city: 'Reykjavik', region: 'Capital Region', address: 'Sólarvegur 3',
    from: 'maison-ember', category: 'RESTAURANT', hourlyRateMinor: 42_000, taxBasisPoints: 2400,
    tagline: 'A warm dining room when the evening is wild',
    description: 'Dark timber, low lamps and an open kitchen near the old harbour. Take the whole house for a wedding dinner, or the mezzanine for your closest twenty.',
    images: ['Dining room with dark timber and pendant lights', 'Plated dish served at a dinner', 'Bar with Edison bulbs and shelves', 'Mezzanine stair above the dining room'],
    review: ['Hildur A.', 5, 'The warmest room in town', 'A storm outside, sixty people singing inside.'],
  },
  {
    slug: 'birkihlid-glass-house', name: 'Birkihlíð Glass House', country: 'Iceland', city: 'Selfoss', region: 'Southern Region', address: 'Birkihlíð 1',
    from: 'cedar-house', category: 'VILLA', hourlyRateMinor: 39_000, taxBasisPoints: 2400, photoNumbers: [2, 1, 3],
    tagline: 'Glass, timber and a very big sky',
    description: 'A house in the south with windows to the horizon and a fire inside. Close enough to the waterfalls for the photographs, far enough from everything else.',
    images: ['Bright lounge with sofas and fireplace', 'Timber and glass house at dusk', 'Lawn beside the house'],
    review: ['Stefán V.', 5, 'The sky did the decorating', 'Green lights over the roof while we cut the cake.'],
  },
];

export const INTERNATIONAL_VENUES: DemoVenue[] = VENUES_ABROAD.map(venueAbroad);

/** Everything the development seed writes: the original collections, then the listings abroad. */
export const SAMPLE_VENDORS: DemoVendor[] = [...DEMO_VENDORS, ...INTERNATIONAL_VENDORS];
export const SAMPLE_VENUES: DemoVenue[] = [...DEMO_VENUES, ...INTERNATIONAL_VENUES];
