// k6 load test — PERF-02 (login + authenticated reads).
// Requires the isolated load environment: `npm run load:env -w @event-platform/backend`
// (dedicated *_load database, verified load users, raised rate limits for that process only).
// Run: k6 run -e LOAD_USER_PASSWORD backend/tests/load/auth.k6.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { API, JSON_HEADERS, loadUserEmail, requireEnv } from './lib/session.js';

const PASSWORD = requireEnv('LOAD_USER_PASSWORD');

export const options = {
  vus: 10,
  duration: '45s',
  thresholds: {
    http_req_failed: ['rate<0.001'],
    'http_req_duration{endpoint:login}': ['p(95)<400'],
    'http_req_duration{endpoint:me}': ['p(95)<150'],
  },
};

export default function () {
  // Each VU signs in as its own verified load user (load-user-1 … load-user-10).
  const login = http.post(`${API}/auth/login`, JSON.stringify({ email: loadUserEmail(__VU), password: PASSWORD }), {
    headers: JSON_HEADERS,
    tags: { endpoint: 'login' },
  });
  check(login, { 'login 200': (r) => r.status === 200 });
  for (let i = 0; i < 5; i += 1) {
    const me = http.get(`${API}/auth/me`, { tags: { endpoint: 'me' } });
    check(me, { 'me 200': (r) => r.status === 200 });
  }
  sleep(0.5);
}
