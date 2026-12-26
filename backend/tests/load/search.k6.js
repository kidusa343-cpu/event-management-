// k6 load test — PERF-04 (venue search / detail) and PERF-05 (availability, quote).
// Requires the isolated load environment (`npm run load:env`); set LOAD_VENUE_COUNT=100000 there to
// measure search against the 100k-venue dataset the target is defined for.
// Run: k6 run backend/tests/load/search.k6.js
import http from 'k6/http';
import { check } from 'k6';
import { API, JSON_HEADERS, futureDate } from './lib/session.js';

export const options = {
  scenarios: {
    browse: {
      executor: 'constant-arrival-rate',
      rate: Number(__ENV.RATE || 100), // iterations per second (one request each)
      timeUnit: '1s',
      duration: __ENV.DURATION || '60s',
      preAllocatedVUs: 50,
      maxVUs: 200,
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.001'],
    'http_req_duration{endpoint:search}': ['p(95)<300'],
    'http_req_duration{endpoint:detail}': ['p(95)<150'],
    'http_req_duration{endpoint:availability}': ['p(95)<100'],
    'http_req_duration{endpoint:quote}': ['p(95)<150'],
    dropped_iterations: ['count==0'],
  },
};

const LOCATIONS = ['Vienna', 'Paris', 'Bali', 'Positano', 'New York', 'Marrakech'];
const CATEGORIES = ['BALLROOM', 'GARDEN', 'TERRACE', 'HOTEL', 'VILLA', 'WATERFRONT'];

export function setup() {
  const res = http.get(`${API}/venues?featured=true&limit=12`, { tags: { endpoint: 'setup' } });
  const all = http.get(`${API}/venues?limit=12`, { tags: { endpoint: 'setup' } });
  const venues = [...res.json('data'), ...all.json('data')].map((v) => ({ id: v.id, slug: v.slug }));
  if (venues.length === 0) throw new Error('no venues in the load database — run npm run load:env');
  return { venues };
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export default function ({ venues }) {
  const roll = Math.random();
  const venue = pick(venues);
  const date = futureDate(30 + Math.floor(Math.random() * 120));
  if (roll < 0.4) {
    const filters = [`location=${encodeURIComponent(pick(LOCATIONS))}`, `guests=${50 + Math.floor(Math.random() * 150)}`];
    if (Math.random() < 0.5) filters.push(`category=${pick(CATEGORIES)}`);
    if (Math.random() < 0.3) filters.push(`date=${date}`);
    const r = http.get(`${API}/venues?${filters.join('&')}&limit=12`, { tags: { endpoint: 'search' } });
    check(r, { 'search 200': (x) => x.status === 200 });
  } else if (roll < 0.6) {
    const r = http.get(`${API}/venues/${venue.slug}`, { tags: { endpoint: 'detail' } });
    check(r, { 'detail 200': (x) => x.status === 200 });
  } else if (roll < 0.85) {
    const r = http.get(`${API}/venues/${venue.id}/availability?date=${date}`, { tags: { endpoint: 'availability' } });
    check(r, { 'availability 200': (x) => x.status === 200 });
  } else {
    const body = JSON.stringify({ date, startTime: '18:00', endTime: '22:00', guestCount: 80 });
    const r = http.post(`${API}/venues/${venue.id}/quote`, body, { headers: JSON_HEADERS, tags: { endpoint: 'quote' } });
    // 200 = priced; 422 = valid "not bookable" answer (e.g. closed that day) — both are correct responses.
    check(r, { 'quote answered': (x) => x.status === 200 || x.status === 422 });
  }
}
