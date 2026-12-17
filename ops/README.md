# Operating www.progwise.net

The live site runs on Hetzner Docker Swarm. Cloudflare proxies `www`. The apex redirects to `www` separately. GitHub Pages still builds a static fallback with hosted booking links. Luma handles workshop registration in both builds.

## Request and data flow

```mermaid
flowchart TD
  Visitor --> CF[Cloudflare DNS and proxy]
  CF -->|HTTPS with authenticated origin pulls| Caddy[Caddy and Let's Encrypt]
  Caddy --> Gateway[NGINX gateway]
  Gateway -->|tasks.web on private overlay| Web[Astro output and Node booking API]
  Web --> DB[(SQLite on pinned worker)]
  Web --> Turnstile
  Web --> Calendar[Google Calendar and Meet]
  Web --> Mailjet
  Web --> AI[OpenAI Responses, vector search and domain lookup]
  Visitor -->|Workshop registration| Luma
  DB --> Snapshot[Worker online snapshot]
  Snapshot -->|age encryption| R2[Private EU R2 bucket]
  Snapshot --> Status[Run status and timestamps]
  Monitor[Manager monitor] -->|Poll every minute| Status
  Monitor -->|Failure or missing run| Mailjet
  Actions[GitHub Actions] --> GHCR
  Actions -->|Restricted SSH command| Manager[Swarm manager]
  Manager -->|Update web image by digest| Web
  GHCR -->|Image pull| Web
```

The manager schedules services. One worker hosts the only web replica and its local volume. A worker outage interrupts bookings. Scheduling the task on a different node without restoring the volume can start an empty database. Pin placement and keep updates stop-first. The application starts maintenance on startup, even without public ingress.

## Start here

| Task | Procedure |
| --- | --- |
| Verify the public service | Run `node ops/smoke.mjs` with Node 22.23 or later |
| Rebuild infrastructure, stage a change or roll back | [Deployment](DEPLOY.md) |
| Investigate a backup alert, restore SQLite or replace a worker | [Recovery](RECOVERY.md) |
| Transfer access, rotate credentials or check costs | [Access inventory](ACCESS.md) |
| Understand reservations, consent, email and cancellations | [Booking behavior](../BOOKING.md) |

The smoke test checks seven routes, cross-origin rejection, advisor configuration and a Calendar availability response. Zero available times can be legitimate. It consumes API requests and sends no messages. A passing result does not verify delivery, AI generation, a live CAPTCHA or a real booking.

## First checks during an incident

On the manager, run these read-only commands in a private terminal.

```sh
docker node ls
docker stack services progwise-prod
docker service ps progwise-prod_web
docker service inspect progwise-prod_web --format '{{json .UpdateStatus}}'
docker stack services progwise-monitor
docker service logs --tail 30 progwise-monitor_watch
```

| Symptom | Check first |
| --- | --- |
| Cloudflare TLS error | Caddy certificate and renewal logs, port 80 challenge routing, matching SNI and Cloudflare Origin Pull CA. Direct origin requests without a client certificate should fail. |
| Static pages work, API returns 403 | Exact HTTPS Origin, POST and JSON. Check `tasks.gateway` from the web task, direct routing to `tasks.web` and a single valid client IP. Check Turnstile hostname and action for verification failures. |
| 502 after rollout | Check worker health and task DNS. A brief gap is possible during a stop-first update. Roll back a persistent failure. |
| No times or a 503 | Check Google grant, calendar access, free/busy including buffers, local reservations and system time. The container health check only tests the homepage. |
| Missing mail | Identify the sender. Mailjet handles verification and reminders. Google handles invitations and cancellations. Check address limits, daily budget, delivery events and suppression lists. |
| AI unavailable or generic answers | Check advisor model access, project quota, vector store permissions, indexed documents and language. Domain lookup uses a separate request. |
| Missing backup or monitor | Check both nodes and the last verified object using [Recovery](RECOVERY.md). |

Keep service dumps, logs, personal links and rendered stacks out of issues, CI artifacts and screenshots. Share sanitized errors and timestamps.

## What changes on merge

The [release workflow](../.github/workflows/booking.yml) updates the web image. It does **not** install these host scripts, apply stack changes, rotate credentials or edit DNS. These are portable versions of the operational scripts. To adopt a change, compare with the installed version, test privately, record the approved revision in the private inventory and deploy the relevant component separately. Never replace a live worker's uploader without its matching snapshot script and endpoint file.

Run `ops/check.sh` with Bash, Docker CLI and Python 3.11+ for offline template and alert tests. On Linux run `ops/backup/test.sh` with Node 22.23+, age, Python 3.11+, util-linux and coreutils. It uses temporary data, local stand-ins for Docker and R2, and real SQLite and age. No production credentials are needed.
