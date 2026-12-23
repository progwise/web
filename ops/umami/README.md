# Private analytics

On a new Swarm, create the private link once on the manager with
`docker network create --driver overlay --attachable --opt encrypted progwise-stats`.
On the pinned worker, place compose.yaml, setup.sh and register.py in a new
owner-only directory ~/.progwise-umami. Run `sh setup.sh && python3 register.py`
there before attaching the website. This replaces the initial admin password
and creates the website. Keep .env, admin-password and site.env private.
Transfer the credentials into the company vault. Update admin-password after
rotating it in the dashboard. Never reinitialize a restored database.

Forward the worker's loopback port using
`ssh -N -L 127.0.0.1:3344:127.0.0.1:3344 WORKER_ALIAS`.
Open http://127.0.0.1:3344 and sign in as admin. Only trusted operators should
have local access. PostgreSQL 16 uses the persistent stats volume. Booking
snapshots exclude this database. Without a separate backup, losing the worker
loses analytics. Use pg_dump before upgrades and keep exports encrypted.

## Enable on release

Confirm the privacy notice and retention plan first. On the manager export
UMAMI_WEBSITE_ID from the worker's site.env and append `-c ops/umami/web.yml`
to the normal production stack command, preserving the gateway, credentials,
proxy trust and any other active overlays. Verify the rendered web service
joins private and stats. The stats network must resolve umami on port 3000.
Remove this overlay and redeploy the original stack to stop collection.
The dashboard and data remain independent. Stop the collector separately
with `docker compose stop` in the worker directory.

Check the dashboard against a known page view, a booking form opened from
a tagged button and a confirmed test reservation. Do not mix synthetic data
with production. Use a separate test website ID. No browser tracker runs.
The web server reports only approved page paths and fixed event names using
a constant user agent. Umami's bot filter is off for this internal sender.
Only successful document requests with Sec-Fetch-Dest document count.
Prefetch, DNT and GPC requests are skipped for page and form views.
Cached responses that bypass Node are invisible. Reopening a tagged URL
counts again. A form opening is not proof of a click.

Compare pageviews with booking-open-SOURCE and booking-confirmed-SOURCE.
The latter counts new confirmed bookings regardless of browser settings.
Direct bookings use direct. Moves do not count again and cancellations
do not subtract. Do not interpret visitors, sessions, devices, geographic
reports or per-user funnels. Umami sees only the server. Events are best
effort and may be dropped during overload or outages. The daily retention task below handles expiry separately from the dashboard.

## Monthly history and expiry

Place retention.sql, retention.sh and monthly.sh in the same private worker
directory as site.env. Run the synthetic test before installing or upgrading:
```sh
sed '/^\\i retention.sql/r retention.sql
/^\\i retention.sql/d' test-retention.sql | docker compose exec -T db psql -X -U umami -v ON_ERROR_STOP=1
sh retention.sh
sh monthly.sh
```
Run retention.sh from the worker user's crontab at 02:21 UTC each day.
Check last-retention for a recent successful run and retention.log for errors.
The transaction saves only completed UTC months in progwise.monthly_totals.
Months with no events have no row. Counts from zero to four display as <5.
No event paths, individual times, identifiers or contact details are archived.
The website ID scopes the inputs. Do not reuse the database for another
production website. The separate test profile is excluded. Reporting starts
after the first complete calendar boundary. The monthly table has no expiry.
Keep it in the private database and include it in any migration. Umami itself
shows rolling event history. Use monthly.sh for the long-term CSV report.

When updating a running service by image, preserve the stats network and
UMAMI_WEBSITE_ID. For a full stack replacement include web.yml explicitly.
See ops/DEPLOY.md for the rollback process. Recheck ingestion after deploying.

### Sales report

Open https://www.progwise.net/de/vertrieb/ using the existing Umami admin login.
The page contains no metrics at build time. The web service exchanges the password
with the private Umami login endpoint. Only an opaque cookie reaches the browser
after login. Sessions live in one web process for up to eight hours and end on
redeploy. Five login attempts per IP or 50 globally in ten minutes trigger throttling.
Keep Umami itself private. No public admin proxy or share URL is needed.

The report reads only event metrics for UMAMI_WEBSITE_ID, from Berlin midnight
on the first selected day through now. Both languages share source IDs. Counts
are events, not visitors or cohorts. Direct and legacy sources are separate.
Confirmations can come from older visits or visits where tracking was declined.
Check the deployed login, report, logout and denied access after logout without
creating bookings. If unavailable, check the internal umami DNS name, configured
site and access to /api/websites/{id}/metrics. Never log passwords, tokens or cookies.

From 23 December 2026 the four bilingual landing pages send booking-click-SOURCE
for primary or middle button activation. The client sends only the source and
language. DNT and GPC suppress both clicks and page views. Click rate divides
these events by page views for the same landing page, not unique visitors.
Periods starting before rollout have incomplete click coverage. A form reload
can create an open without a click. No new visitor identifier is used.
