// k6 load test — PERF-01. Run: k6 run backend/tests/load/health.k6.js (API must be running)
import http from 'k6/http';
import { check } from 'k6';

const BASE = __ENV.API_URL || 'http://127.0.0.1:4300';

export const options = {
  stages: [
    { duration: '15s', target: 50 },
    { duration: '30s', target: 50 },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.001'],
    'http_req_duration{endpoint:live}': ['p(95)<20'],
    'http_req_duration{endpoint:ready}': ['p(95)<50'],
  },
};

export default function () {
  const live = http.get(`${BASE}/health/live`, { tags: { endpoint: 'live' } });
  check(live, { 'live 200': (r) => r.status === 200 });
  const ready = http.get(`${BASE}/health/ready`, { tags: { endpoint: 'ready' } });
  check(ready, { 'ready 200': (r) => r.status === 200 });
}
