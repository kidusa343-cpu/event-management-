// k6 stress/spike/soak — PERF-03. SCENARIO=stress|spike|soak (default stress).
// Long-running: run manually against a production build + dedicated DB.
import http from 'k6/http';
import { check } from 'k6';

const BASE = __ENV.API_URL || 'http://127.0.0.1:4300';
const PROFILES = {
  stress: { executor: 'ramping-vus', stages: [{ duration: '2m', target: 100 }, { duration: '3m', target: 300 }, { duration: '1m', target: 0 }] },
  spike: { executor: 'ramping-vus', stages: [{ duration: '30s', target: 10 }, { duration: '10s', target: 300 }, { duration: '1m', target: 300 }, { duration: '10s', target: 10 }, { duration: '1m', target: 10 }] },
  soak: { executor: 'constant-vus', vus: 30, duration: '2h' },
};

export const options = {
  scenarios: { main: PROFILES[__ENV.SCENARIO || 'stress'] },
  thresholds: {
    // Overload must degrade to 429/503, never to 500.
    'checks{check:no_5xx_except_503}': ['rate==1'],
  },
};

export default function () {
  const res = http.get(`${BASE}/api/v1/health/ready`);
  check(res, { no_5xx_except_503: (r) => r.status < 500 || r.status === 503 });
}
