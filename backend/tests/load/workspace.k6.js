// k6 load test — WS-PERF: the planning workspace's hot paths under concurrent planners.
// setup(): each VU's verified load user creates a workspace with a chosen vendor option (priced by the
// server from the published listing), a saved alternative and a custom item. Then every VU repeatedly
// opens the dashboard, the plan (which re-checks listing prices), the budget, and saves a note —
// the requests a planner makes while moving between sections.
// Requires `npm run load:env` (LOAD_USER_COUNT >= VUS). Run:
// k6 run -e LOAD_USER_PASSWORD backend/tests/load/workspace.k6.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { API, loadUserEmail, login, requireEnv } from './lib/session.js';

const VUS = Number(__ENV.VUS || 20);

export const options = {
  setupTimeout: '180s',
  scenarios: { planners: { executor: 'constant-vus', vus: VUS, duration: __ENV.DURATION || '60s' } },
  thresholds: {
    http_req_failed: ['rate<0.001'],
    'http_req_duration{endpoint:overview}': ['p(95)<300'],
    'http_req_duration{endpoint:items}': ['p(95)<300'],
    'http_req_duration{endpoint:budget}': ['p(95)<200'],
    'http_req_duration{endpoint:note}': ['p(95)<300'],
  },
};

export function setup() {
  const password = requireEnv('LOAD_USER_PASSWORD');
  const vendor = http.get(`${API}/vendors/saba-table-catering`, { tags: { endpoint: 'setup' } }).json('data');
  const option = vendor.services[0];
  const planners = [];
  for (let n = 1; n <= VUS; n += 1) {
    const headers = login(loadUserEmail(n), password);
    const ws = http.post(`${API}/workspaces`, JSON.stringify({ name: `Load wedding ${n}`, eventType: 'WEDDING' }), { headers, tags: { endpoint: 'setup' } });
    if (ws.status !== 201) throw new Error(`create workspace failed: ${ws.status} ${ws.body}`);
    const id = ws.json('data.id');
    const add = (body) => {
      const res = http.post(`${API}/workspaces/${id}/items`, JSON.stringify(body), { headers, tags: { endpoint: 'setup' } });
      if (res.status !== 201) throw new Error(`add item failed: ${res.status} ${res.body}`);
      return res.json('data');
    };
    const chosen = add({ source: 'VENDOR_OPTION', vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[0].id, status: 'SELECTED' });
    add({ source: 'VENDOR_OPTION', vendorSlug: vendor.slug, optionSlug: option.slug, packageId: option.packages[option.packages.length - 1].id, status: 'SAVED' });
    add({ source: 'CUSTOM', category: 'DECORATION_SETUP', title: 'Flowers from family', amountMinor: 500000, status: 'SELECTED' });
    planners.push({ headers, id, itemId: chosen.id });
  }
  return { planners };
}

export default function (data) {
  const p = data.planners[(__VU - 1) % data.planners.length];
  const get = (path, endpoint) => http.get(`${API}/workspaces/${p.id}${path}`, { headers: p.headers, tags: { endpoint } });

  check(get('/overview', 'overview'), { 'overview 200': (r) => r.status === 200 });
  const items = get('/items', 'items');
  check(items, { 'items 200': (r) => r.status === 200 });
  check(get('/budget', 'budget'), { 'budget 200': (r) => r.status === 200 });

  const item = items.json('data.items').find((i) => i.id === p.itemId);
  const note = http.patch(`${API}/workspaces/${p.id}/items/${p.itemId}`, JSON.stringify({ version: item.version, notes: `Note ${__ITER}` }), { headers: p.headers, tags: { endpoint: 'note' } });
  // A 409 would mean another request bumped the version; each VU owns its workspace, so expect 200.
  check(note, { 'note 200': (r) => r.status === 200 });
  sleep(0.3);
}
