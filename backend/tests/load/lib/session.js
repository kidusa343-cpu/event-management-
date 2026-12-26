// Shared k6 helpers. Credentials come only from the environment (see `npm run load:env`).
import http from 'k6/http';

export const BASE = __ENV.API_URL || 'http://127.0.0.1:4300';
export const API = `${BASE}/api/v1`;
export const JSON_HEADERS = { 'Content-Type': 'application/json' };

export function requireEnv(name) {
  const value = __ENV[name];
  if (!value) throw new Error(`${name} must be set (pass it with -e ${name})`);
  return value;
}

export function loadUserEmail(n) {
  return `load-user-${n}@load.event-platform.local`;
}

/** Logs in with a fresh cookie jar and returns explicit headers for later authenticated calls. */
export function login(email, password) {
  const jar = new http.CookieJar();
  const res = http.post(`${API}/auth/login`, JSON.stringify({ email, password }), { headers: JSON_HEADERS, jar, tags: { endpoint: 'setup' } });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status} ${res.body}`);
  const sid = res.cookies.sid && res.cookies.sid[0] ? res.cookies.sid[0].value : null;
  if (!sid) throw new Error('login response did not set the session cookie');
  return { Cookie: `sid=${sid}`, 'X-CSRF-Token': res.json('data.csrfToken'), ...JSON_HEADERS };
}

/** YYYY-MM-DD for today + n days (UTC). */
export function futureDate(days) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}
