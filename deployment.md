# Deployment

How to put the platform on a server. Rehearsed on 2026-12-30 with a fresh copy of the project, a separate PostgreSQL 16 with TLS, an empty database and HTTPS in front ([what was tried](#10-what-was-rehearsed)). Nothing has been deployed yet.

```
visitor ──https──▶ proxy (Caddy, nginx, load balancer) ──▶ web server :3000 ──▶ API :4000 ──▶ PostgreSQL 16
```

Only the proxy is reachable from the internet. Web server, API and database are not.

## 1. What the platform does not do

**It sends no email** (decided 2026-12-30). People sign in with their email address and a password as usual, but nobody confirms the address, so a new customer can book at once. What follows from that:

* **Forgotten passwords are your job.** The page "Forgot password" shows `SUPPORT_CONTACT`. When somebody writes, make sure that the account is theirs, for example by asking about their bookings. Then make a link on the server and send it to them alone; it works once, for 24 hours, and signs out every device:

  ```bash
  npm run reset-link -- person@example.com
  ```

* **An address may be wrong or somebody else's.** Vendors see it on a booking and should not rely on it alone. Made-up accounts can book, too; vendors can cancel such bookings.
* **Invitations to an event** go out as a link that the organiser sends.

**It takes no payments.** Bookings are made without any payment.

**It sells no flights yet.** Ethiopian Airlines' booking service is not connected, so flights are off in production: the airline is listed like a vendor, and its pages say that flights cannot be booked yet. The made-up flights of the development setup are refused there. What is needed: [`ethiopian-airlines.md`](ethiopian-airlines.md).

## 2. What you need

* A server with Node.js 24 (`.nvmrc`) and npm 10 or later. The API and the web server used about 330 MB of memory each in the rehearsal; building needs more, so plan for 2 GB or more.
* PostgreSQL 16. The migrations add the extensions `btree_gist` and `pg_trgm`; the database's owner may do that, no superuser is needed.
* A domain and a proxy that provides HTTPS. Sign-in does not work without HTTPS.

## 3. Database

Run once as the database's administrator. The owner changes tables, the application only reads and writes. Make both passwords with `openssl rand -hex 24`: other characters would have to be escaped in the URL.

```sql
CREATE ROLE event_owner LOGIN PASSWORD '<owner password>';
CREATE ROLE event_app   LOGIN PASSWORD '<app password>';
CREATE DATABASE event_platform OWNER event_owner;
REVOKE ALL ON DATABASE event_platform FROM PUBLIC;
GRANT CONNECT ON DATABASE event_platform TO event_app;
```

Then, connected to `event_platform` as `event_owner`, **before the first migration**:

```sql
GRANT USAGE ON SCHEMA public TO event_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO event_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO event_app;
```

## 4. Settings

```bash
cp .env.production.example .env    # on the server, in the project's root
chmod 600 .env                     # then fill in every <…> and WEB_API_KEY
```

The API, the web server and the migrations all read this file. Variables set by the system win over it.

| Only you can provide | |
|---|---|
| `DATABASE_URL` | host and password of `event_app` |
| `CORS_ORIGINS`, `APP_BASE_URL` | your domain, with `https://` |
| `WEB_API_KEY` | `openssl rand -hex 32` |
| `SUPPORT_CONTACT` | how people reach you when they forgot their password |
| `WEB_TRUSTED_PROXIES` | the number of proxies in front of the web server. Too low: visitors share one request limit. Too high: a visitor can pretend to have another address |

There is no administrator to create: the seeded one is for development only, and the site has no administrator's page.

## 5. Install, build, migrate

```bash
npm ci --include=dev      # without --include=dev the build fails wherever NODE_ENV=production is already set
npm run build
DATABASE_URL='postgresql://event_owner:<owner password>@<host>:5432/event_platform?sslmode=verify-full' npm run db:deploy
```

Never in production: `npm run db:seed` (refuses: its businesses are invented), `npm run db:migrate` and `npm run dev` (development tools).

A new database is empty. The site says so and works; venues and vendors appear when real businesses sign up at `/vendor/register` and publish.

## 6. Start

Two processes, started separately so that each is restarted by itself. As systemd services, with `event` standing for the user that owns the project:

```ini
# /etc/systemd/system/event-api.service
[Unit]
Description=Event platform API
After=network-online.target
Wants=network-online.target

[Service]
User=event
WorkingDirectory=/srv/event-platform/backend
ExecStart=/usr/bin/node dist/server.js
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
```

```ini
# /etc/systemd/system/event-web.service
[Unit]
Description=Event platform website
After=event-api.service

[Service]
User=event
WorkingDirectory=/srv/event-platform/frontend
Environment=NODE_ENV=production
ExecStart=/usr/bin/node ../node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3000 --keepAliveTimeout 130000
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
```

* `--hostname 127.0.0.1` keeps visitors from going around the proxy. `npm start` would listen on every address.
* `--keepAliveTimeout` must be longer than the proxy keeps idle connections (Caddy 2 minutes, many load balancers 60 s). Otherwise a save sent at the wrong moment is lost.
* Run **one** API process. Request limits are counted in its memory; several processes need a shared store first (`security.md` §4).

The proxy, as an example. Caddy gets its certificate by itself:

```
your-domain.example {
    reverse_proxy 127.0.0.1:3000
}
```

nginx needs three things: the visitor's address, the original host, and room for photos (its default of 1 MB refuses them; ours is 5 MB).

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 6m;
}
```

**HTTPS is for good.** The site tells browsers to use only HTTPS for a year, on this domain **and all its subdomains** (`Strict-Transport-Security` in `frontend/next.config.ts` and the API's `middleware/security.ts`). If a subdomain of yours still needs plain http, remove `includeSubDomains` before the first start.

**On a hosting platform** instead of a server of your own: two services from the same project, API and web. Give the API `API_HOST=0.0.0.0`, no public address, and health check `/health/ready`. Give the web service the API's internal address as `API_INTERNAL_URL`, at build time too, and the platform's port with `--port`, without `--hostname 127.0.0.1`.

## 7. Check it

```bash
curl -s  https://your-domain.example/api/v1/health/ready      # {"data":{"status":"ok",…"database":"ok"}}
curl -sI http://your-domain.example | head -1                 # a redirect to https
curl -m 5 http://your-domain.example:4000/health/live         # must fail: the API is not public
curl -m 5 http://your-domain.example:3000/                    # must fail: neither is the web server
```

Then read the API's log (`journalctl -u event-api`):

* `API listening` must say `"env":"production"`.
* `Email is off` is as it should be.
* `A request came without the web server's key`: `WEB_API_KEY` is missing or different on the web server.
* `The web server does not say which visitor…`: `WEB_TRUSTED_PROXIES` is missing.

Last, by hand: sign up as a vendor and publish a listing with a photo. In a private window, sign up as a customer and book it. Cancel the booking and delete the listing.

## 8. Updates and going back

```bash
pg_dump -Fc -f before-update.dump '<owner URL>'     # 1. a backup, before the migrations
git pull && npm ci --include=dev && npm run build   # 2. the new version
DATABASE_URL='<owner URL>' npm run db:deploy        # 3. the migrations
systemctl restart event-api event-web               # 4. saves in progress are finished first
```

**The version with invitations (2027-01-01)** brings two migrations, `20270101090000_anniversary_event_type` and `20270101091000_guest_invitations`. They only add, so the old version keeps working with them: run step 3 before the new version starts. Without them the Guests page fails.

Building replaces the files the running website uses, so visitors can see errors until step 4. To avoid that, build in a second folder and switch.

Go back if `/health/ready` does not answer `ok`, if signing in or booking fails, or if the API's log fills with `"level":50`. Check out the previous commit, repeat step 2 and restart. Never undo a migration by hand; if the data must go back too, restore the backup into a new database and point `DATABASE_URL` at it:

```bash
pg_restore --exit-on-error -d '<owner URL of the new, empty database>' before-update.dump
```

## 9. Looking after it

* **Backups:** every day, kept on another machine, and restored once as a test. Photos and files are stored in the database, so its backup contains everything except `.env`.
* **Watch** `/api/v1/health/ready` from outside. It answers `503` when the database is away; the API reconnects by itself.
* **Dependencies:** `npm audit` in CI fails from "high" on.

## 10. What was rehearsed

On 2026-12-30, with server time in UTC, the two database roles above and nothing from the development machine's settings:

| Tried | Result |
|---|---|
| Install and build of a fresh copy | works with `--include=dev`; without it the build fails |
| The 14 migrations of that day on an empty database, as an owner without superuser rights | applied; the result matches the code; running it again changes nothing |
| Database connection | `verify-full` works, with `sslrootcert` for a certificate of one's own; `require` works for the migrations only |
| Missing or unsafe settings | the API stops and names each one |
| 15 addresses on an empty database | all as expected |
| A vendor signs up, publishes with a photo; a customer signs up, confirms and books; the vendor withdraws the listing | the existing browser tests VW-E2E-05 and MKT-E2E-01, passed. (That day a customer still had to confirm the address; the link was put in place by hand. Since then nobody has to, and both tests passed again on the test setup.) |
| Database gone for a moment | `503`, a clear message to visitors, back without a restart |
| Stopping and crashing | stopping ends in 0; a crash ended in 0 as well, which "restart on failure" ignores: fixed, now 1 (OPS-EXIT) |
| Backup, and restore into a new database | same data, triggers, indexes and rights |

**Not tried:** a real server, a real domain and certificate, Caddy and nginx (a small stand-in added the headers), a hosting platform.
