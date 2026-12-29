// k6 stress/spike/soak — PERF-03. SCENARIO=stress|spike|soak (default stress).
// Long-running: run manually against a production build + dedicated DB (`npm run load:env`).
// Visitors look around: the pages everybody opens, next to the readiness check a load balancer asks for.
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.API_URL || 'http://127.0.0.1:4300';
const PROFILES = {
  stress: { executor: 'ramping-vus', stages: [{ duration: '2m', target: 100 }, { duration: '3m', target: 300 }, { duration: '1m', target: 0 }] },
  spike: { executor: 'ramping-vus', stages: [{ duration: '30s', target: 10 }, { duration: '10s', target: 300 }, { duration: '1m', target: 300 }, { duration: '10s', target: 10 }, { duration: '1m', target: 10 }] },
  soak: { executor: 'constant-vus', vus: 30, duration: __ENV.DURATION || '2h' },
};

export const options = {
  scenarios: { main: PROFILES[__ENV.SCENARIO || 'stress'] },
  thresholds: {
    // Overload must degrade to 429/503, never to 500.
    'checks{check:no_5xx_except_503}': ['rate==1'],
    'checks{check:page there}': ['rate==1'],
  },
};

const PAGES = [
  '/health/ready',
  '/venues?limit=12',
  '/venues?location=Paris&guests=100&limit=12',
  '/venues/grand-aurelia-ballroom',
  '/vendors?category=FOOD_CATERING&limit=12',
  '/vendors/saba-table-catering',
];

export default function () {
  const path = PAGES[Math.floor(Math.random() * PAGES.length)];
  const res = http.get(`${BASE}/api/v1${path}`, { tags: { name: path } });
  check(res, {
    no_5xx_except_503: (r) => r.status < 500 || r.status === 503,
    'page there': (r) => r.status === 200 || r.status === 429 || r.status === 503,
  });
  // Somebody reading a page, not a machine gun; the soak must be able to run for hours.
  if (__ENV.SCENARIO === 'soak') sleep(1);
}
