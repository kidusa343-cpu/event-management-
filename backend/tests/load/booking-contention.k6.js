// k6 concurrency test — BKG-CONC / PERF-06: 50 venue managers' "accept" clicks race for ONE slot.
// setup(): 50 verified load users each request the same overlapping slot (requests never hold
// inventory), then 50 VUs accept all 50 requests at the same instant. Exactly one may succeed;
// the other 49 must get 409 SLOT_UNAVAILABLE from the PostgreSQL exclusion constraint.
// Requires `npm run load:env` (LOAD_USER_COUNT >= 50). Each run picks a fresh date, so it can be repeated.
// Run: k6 run -e LOAD_USER_PASSWORD -e SEED_ADMIN_EMAIL -e SEED_ADMIN_PASSWORD backend/tests/load/booking-contention.k6.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';
import { API, JSON_HEADERS, futureDate, loadUserEmail, login, requireEnv } from './lib/session.js';

const CONTENDERS = 50;
const accepted = new Counter('bookings_accepted');
const conflicts = new Counter('slot_conflicts');
const unexpected = new Counter('unexpected_responses');
const acceptedAfterRace = new Counter('accepted_after_race');

http.setResponseCallback(http.expectedStatuses(200, 409));

export const options = {
  setupTimeout: '180s',
  scenarios: { race: { executor: 'per-vu-iterations', vus: CONTENDERS, iterations: 1, maxDuration: '60s' } },
  thresholds: {
    bookings_accepted: ['count==1'],
    slot_conflicts: [`count==${CONTENDERS - 1}`],
    unexpected_responses: ['count==0'],
    accepted_after_race: ['count==1'],
    'http_req_duration{endpoint:accept}': ['p(95)<500'],
  },
};

export function setup() {
  const userPassword = requireEnv('LOAD_USER_PASSWORD');
  const manager = login(requireEnv('SEED_ADMIN_EMAIL'), requireEnv('SEED_ADMIN_PASSWORD'));
  const orgs = http.get(`${API}/organizations?limit=100`, { headers: manager, tags: { endpoint: 'setup' } }).json('data');
  const org = orgs.find((o) => o.slug === 'demo-venue-collection');
  if (!org) throw new Error('demo organization not found — run npm run load:env');
  const venue = http.get(`${API}/venues/grand-aurelia-ballroom`, { tags: { endpoint: 'setup' } }).json('data');

  const date = futureDate(60 + Math.floor(Math.random() * 400));
  const schedule = { date, startTime: '18:00', endTime: '22:00', guestCount: 120 };
  const quote = http.post(`${API}/venues/${venue.id}/quote`, JSON.stringify(schedule), { headers: JSON_HEADERS, tags: { endpoint: 'setup' } });
  if (quote.status !== 200 || !quote.json('data.available')) throw new Error(`quote failed: ${quote.status} ${quote.body}`);

  const requestIds = [];
  const customers = [];
  for (let n = 1; n <= CONTENDERS; n += 1) {
    const customer = login(loadUserEmail(n), userPassword);
    const key = `k6-contention-${date}-${n}-${Math.random().toString(36).slice(2, 12)}`;
    const res = http.post(
      `${API}/booking-requests`,
      JSON.stringify({ ...schedule, venueId: venue.id, eventType: 'WEDDING', expectedTotalMinor: quote.json('data.quote.totalMinor') }),
      { headers: { ...customer, 'Idempotency-Key': key }, tags: { endpoint: 'setup' } },
    );
    if (res.status !== 201) throw new Error(`booking request ${n} failed: ${res.status} ${res.body}`);
    requestIds.push(res.json('data.id'));
    customers.push(customer);
  }
  return { orgId: org.id, requestIds, customers, manager, startAt: Date.now() + 3000 };
}

export default function ({ orgId, requestIds, manager, startAt }) {
  sleep(Math.max(0, startAt - Date.now()) / 1000); // barrier: every VU fires at the same instant
  const id = requestIds[__VU - 1];
  const res = http.post(`${API}/organizations/${orgId}/booking-requests/${id}/accept`, '{}', {
    headers: manager,
    tags: { endpoint: 'accept' },
  });
  if (res.status === 200) accepted.add(1);
  else if (res.status === 409 && res.json('error.code') === 'SLOT_UNAVAILABLE') conflicts.add(1);
  else unexpected.add(1, { status: String(res.status) });
  check(res, { 'accepted or slot unavailable': (r) => r.status === 200 || r.status === 409 });
}

export function teardown({ requestIds, customers }) {
  // Independent re-read after the race: every customer looks at their own request, exactly one is ACCEPTED.
  // (Not the venue's inbox: it shows the first 200, waiting ones first, which repeated runs soon fill.)
  let confirmed = 0;
  requestIds.forEach((id, n) => {
    const res = http.get(`${API}/booking-requests/${id}`, { headers: customers[n], tags: { endpoint: 'setup' } });
    check(res, { 'request readable by its customer': (r) => r.status === 200 && ['PENDING', 'ACCEPTED'].includes(r.json('data.status')) });
    if (res.status === 200 && res.json('data.status') === 'ACCEPTED' && res.json('data.bookingId')) confirmed += 1;
  });
  acceptedAfterRace.add(confirmed);
}
