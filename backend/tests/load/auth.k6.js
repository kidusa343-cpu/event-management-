// k6 load test — PERF-02 (login + authenticated reads).
// Requires the isolated load environment: `npm run load:env -w @event-platform/backend`
// (dedicated *_load database, verified load users, raised rate limits for that process only).
// Run: k6 run -e LOAD_USER_PASSWORD backend/tests/load/auth.k6.js
// Default: 10 people signing in and then reading, one after the other. The target is named for 20 sign-ins
// arriving every second whatever the server does, so measure it with -e RATE=20 (needs 50 load users).
import http from 'k6/http';
import { check, sleep } from 'k6';
import { API, JSON_HEADERS, loadUserEmail, requireEnv } from './lib/session.js';

const PASSWORD = requireEnv('LOAD_USER_PASSWORD');

const RATE = Number(__ENV.RATE || 0);

export const options = {
  scenarios: {
    signin: RATE
      ? { executor: 'constant-arrival-rate', rate: RATE, timeUnit: '1s', duration: __ENV.DURATION || '60s', preAllocatedVUs: 50, maxVUs: 50 }
      : { executor: 'constant-vus', vus: 10, duration: __ENV.DURATION || '45s' },
  },
  thresholds: {
    http_req_failed: ['rate<0.001'],
    'http_req_duration{endpoint:login}': ['p(95)<400'],
    'http_req_duration{endpoint:me}': ['p(95)<150'],
    ...(RATE ? { dropped_iterations: ['count==0'] } : {}),
  },
};

export default function () {
  // Each VU signs in as its own verified load user (load-user-1, load-user-2, …).
  const login = http.post(`${API}/auth/login`, JSON.stringify({ email: loadUserEmail(__VU), password: PASSWORD }), {
    headers: JSON_HEADERS,
    tags: { endpoint: 'login' },
  });
  check(login, { 'login 200': (r) => r.status === 200 });
  for (let i = 0; i < (RATE ? 1 : 5); i += 1) {
    const me = http.get(`${API}/auth/me`, { tags: { endpoint: 'me' } });
    check(me, { 'me 200': (r) => r.status === 200 });
  }
  if (!RATE) sleep(0.5);
}
