// k6 load test — VENDOR-PERF: vendors at work while customers browse and book the same listings.
//  - vendors:   each VU is the owner of one business: dashboard, listings, one listing, its calendar, bookings.
//  - customers: category page, category page for a date, a vendor's page, one option's calendar.
//  - bookings:  customers book free dates of different options (constant arrival rate).
//  - publish:   one vendor takes a listing down and puts it back; the marketplace must agree at once.
//  - race:      RACERS customers confirm the same option and day at the same moment; exactly one may win.
// Requires `npm run load:env` with LOAD_VENDOR_COUNT >= VUS and LOAD_USER_COUNT >= RACERS. Run:
// k6 run -e LOAD_USER_PASSWORD backend/tests/load/vendor.k6.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';
import exec from 'k6/execution';
import { API, futureDate, loadUserEmail, login, requireEnv } from './lib/session.js';

const VUS = Number(__ENV.VUS || 20);
const RACERS = Number(__ENV.RACERS || 40);
const BOOKINGS_PER_SECOND = Number(__ENV.BOOKINGS || 5);
const DURATION = __ENV.DURATION || '45s';

const raceWon = new Counter('race_won');
const raceLost = new Counter('race_lost');
const raceOther = new Counter('race_unexpected');
const outOfStep = new Counter('marketplace_out_of_step');

// 404 right after unpublishing and 409 for a date someone else took are correct answers.
http.setResponseCallback(http.expectedStatuses({ min: 200, max: 299 }, 404, 409));

export const options = {
  setupTimeout: '240s',
  scenarios: {
    vendors: { executor: 'constant-vus', exec: 'vendor', vus: VUS, duration: DURATION },
    customers: { executor: 'constant-vus', exec: 'customer', vus: VUS, duration: DURATION },
    bookings: { executor: 'constant-arrival-rate', exec: 'book', rate: BOOKINGS_PER_SECOND, timeUnit: '1s', duration: DURATION, preAllocatedVUs: 20 },
    publish: { executor: 'constant-vus', exec: 'publish', vus: 1, duration: DURATION },
    race: { executor: 'per-vu-iterations', exec: 'race', vus: RACERS, iterations: 1, startTime: DURATION, maxDuration: '60s' },
  },
  thresholds: {
    http_req_failed: ['rate<0.001'],
    'http_req_duration{endpoint:dashboard}': ['p(95)<300'],
    'http_req_duration{endpoint:listings}': ['p(95)<300'],
    'http_req_duration{endpoint:listing}': ['p(95)<150'],
    'http_req_duration{endpoint:calendar}': ['p(95)<150'],
    'http_req_duration{endpoint:desk}': ['p(95)<300'],
    'http_req_duration{endpoint:category}': ['p(95)<300'],
    'http_req_duration{endpoint:category_date}': ['p(95)<300'],
    'http_req_duration{endpoint:vendor_page}': ['p(95)<150'],
    'http_req_duration{endpoint:option_calendar}': ['p(95)<150'],
    'http_req_duration{endpoint:book}': ['p(95)<500'],
    marketplace_out_of_step: ['count==0'],
    race_won: ['count==1'],
    race_lost: [`count==${RACERS - 1}`],
    race_unexpected: ['count==0'],
  },
};

const CATEGORIES = ['FOOD_CATERING', 'TRANSPORTATION', 'DECORATION_SETUP', 'PHOTOGRAPHY_MEDIA', 'RENTALS_EQUIPMENT', 'ACCOMMODATION', 'ENTERTAINMENT', 'ACTIVITIES_EXPERIENCES', 'OTHER_SERVICES'];
const setupTag = { tags: { endpoint: 'setup' } };
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function setup() {
  const password = requireEnv('LOAD_USER_PASSWORD');
  const people = [];
  for (let n = 1; n <= Math.max(VUS, RACERS); n += 1) people.push(login(loadUserEmail(n), password));
  const vendors = people.slice(0, VUS).map((headers) => {
    const org = http.get(`${API}/organizations?limit=10`, { headers, ...setupTag }).json('data').find((o) => o.slug.startsWith('load-business-'));
    const cards = http.get(`${API}/organizations/${org.id}/listings`, { headers, ...setupTag }).json('data');
    return { headers, org: org.id, listings: cards.map((c) => ({ id: c.id, slug: c.slug, kind: c.kind })) };
  });
  // Vehicles are booked by the day, so one option has a free date for every day of the year.
  const cars = http.get(`${API}/vendors?category=TRANSPORTATION&limit=50`, setupTag).json('data').map((v) => {
    const detail = http.get(`${API}/vendors/${v.slug}`, setupTag).json('data');
    return detail.services.map((s) => ({ vendor: v.slug, option: s.slug, pkg: s.packages.find((p) => p.unit === 'PER_DAY'), taken: s.unavailableDates.concat(detail.unavailableDates || []) }));
  }).flat().filter((c) => c.pkg);
  if (cars.length === 0) throw new Error('no vehicles to book — run load:env with LOAD_VENDOR_COUNT');
  // What the race is for: a day no other scenario books, still free after earlier runs on this database.
  const prize = cars.flatMap((car) => [360, 361, 362, 363, 364].map((d) => ({ car, date: futureDate(d) }))).find((x) => !x.car.taken.includes(x.date));
  if (!prize) throw new Error('every day left for the race is taken — run load:env again');
  return { people, vendors, cars, prize, startAt: Date.now() };
}

const get = (path, endpoint, headers) => http.get(`${API}${path}`, { headers: headers || {}, tags: { endpoint, name: endpoint } });
const ok = (res) => check(res, { '200': (r) => r.status === 200 });

export function vendor({ vendors }) {
  const v = vendors[(exec.vu.idInTest - 1) % vendors.length];
  const base = `/organizations/${v.org}`;
  const one = pick(v.listings);
  ok(get(`${base}/dashboard`, 'dashboard', v.headers));
  sleep(0.3);
  ok(get(`${base}/listings`, 'listings', v.headers));
  sleep(0.3);
  ok(get(`${base}/listings/${one.id}`, 'listing', v.headers));
  ok(get(`${base}/calendar/${one.kind === 'VENUE' ? 'venue' : 'listing'}/${one.id}`, 'calendar', v.headers));
  sleep(0.3);
  ok(get(`${base}/bookings?bucket=${pick(['confirmed', 'upcoming', 'completed', 'cancelled', 'new'])}`, 'desk', v.headers));
  sleep(0.3);
}

export function customer({ cars }) {
  ok(get(`/vendors?category=${pick(CATEGORIES)}`, 'category'));
  sleep(0.3);
  ok(get(`/vendors?category=TRANSPORTATION&date=${futureDate(10 + Math.floor(Math.random() * 90))}`, 'category_date'));
  sleep(0.3);
  const car = pick(cars);
  ok(get(`/vendors/${car.vendor}`, 'vendor_page'));
  sleep(0.3);
  ok(get(`/vendors/${car.vendor}/options/${car.option}/availability`, 'option_calendar'));
  sleep(0.3);
}

function reserve(headers, car, date, key, endpoint) {
  return http.post(
    `${API}/bookings/vendor`,
    JSON.stringify({ vendorSlug: car.vendor, optionSlug: car.option, packageId: car.pkg.id, date, expectedTotalMinor: car.pkg.priceMinor }),
    { headers: { ...headers, 'Idempotency-Key': key }, tags: { endpoint, name: endpoint } },
  );
}

export function book({ people, cars, startAt }) {
  const i = exec.scenario.iterationInTest;
  const res = reserve(people[i % people.length], cars[i % cars.length], futureDate(200 + (Math.floor(i / cars.length) % 150)), `k6-book-${startAt}-${i}-abcdef`, 'book');
  check(res, { 'booked, or taken or closed that day': (r) => r.status === 201 || r.status === 409 || r.status === 422 });
}

export function publish({ vendors }) {
  const v = vendors[vendors.length - 1];
  const l = v.listings.find((x) => x.kind === 'VENDOR');
  const headers = { ...v.headers };
  for (const [action, expected] of [['unpublish', 404], ['publish', 200]]) {
    const done = http.post(`${API}/organizations/${v.org}/listings/${l.id}/${action}`, '{}', { headers, tags: { endpoint: 'publish', name: 'publish' } });
    check(done, { [`${action} 200`]: (r) => r.status === 200 });
    const seen = http.get(`${API}/vendors/${l.slug}`, { tags: { endpoint: 'publish_check', name: 'publish_check' } });
    if (seen.status !== expected) outOfStep.add(1, { action, status: String(seen.status) });
  }
  sleep(1);
}

export function race({ people, prize, startAt }) {
  sleep(1);
  const n = exec.scenario.iterationInTest;
  const res = reserve(people[n % people.length], prize.car, prize.date, `k6-race-${startAt}-${n}-abcdef`, 'race');
  if (res.status === 201) raceWon.add(1);
  else if (res.status === 409 && res.json('error.code') === 'SLOT_UNAVAILABLE') raceLost.add(1);
  else raceOther.add(1, { status: String(res.status) });
}
