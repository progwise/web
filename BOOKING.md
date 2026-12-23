# Booking on progwise.net

The Docker build serves the static Astro output and a same-origin Node API. Both languages use the same calendar and SQLite database. Production serves direct booking on Swarm. The separate GitHub Pages fallback links to the production booking form. Workshops always link to Luma.

## From the homepage to an appointment

All homepage and landing page buttons open /book/ or /de/book/ directly with an audience and source. Visitors select a time and confirm via a single-use email link. A different browser asks for an explicit click. The legacy six-digit verification API remains available for earlier clients. Workshops keep Luma registration.

The server redirects /project/ and /de/project/ to the booking page for the same audience and drops the chat token from the link. They belonged to an AI chat that prepared the call before any times were shown. It was removed in December 2026 because it put too many steps before an appointment.

## Appointments from the retired chat

The chat could book an appointment into a colleague's calendar and stored that host with the booking. These bookings keep their time, invitation and management link. Rescheduling one sends the standard invitation without the technical details collected in the chat.

While any are outstanding, keep the private BOOKING_TEAM JSON unchanged. Each entry needs the `id` stored with the booking and `owner`, the calendar ID. A booking whose host is missing stays as it is. Moving or cancelling it fails, no reminder is sent, and the visitor's link keeps working once the entry is restored. New bookings use the organizer's calendar and need no roster.

No date makes the setting safe to remove. A rescheduled appointment keeps its host, and every move opens a new 14-day window. Remove BOOKING_TEAM and the host lookup only when this check on the worker prints 0. It counts every booking that names a host, including those waiting for cleanup.

```sh
cid=$(docker ps -q --filter label=com.docker.swarm.service.name=progwise-prod_web --filter health=healthy)
docker exec -i "$cid" node --input-type=module <<'JS'
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(process.env.DB_PATH, { readOnly: true });
const query = "SELECT count(*) AS hosted FROM bookings WHERE json_extract(payload,'$.host') IS NOT NULL";
console.log(db.prepare(query).get().hosted);
JS
```

On startup the service deletes the tables the chat used for verified contacts, saved conversations and host matching.

## Rules and ownership

- The company and developer calls share 16:30 and 18:30 in Asia/Nicosia every day. The browser displays the visitor's time zone. Minimum notice is four hours and the rolling window is 14 days.
- Each 20-minute Meet call needs an uninterrupted 110 minutes. Check Google FreeBusy and local reservations when showing times, sending a link and confirming. Busy intervals that just touch a boundary are allowed. A calendar error hides availability.
- Guests choose English or German for the conversation. The form language sets the default and controls the verification email. The chosen language controls the event title, agenda, management link destination and reminder text. Google controls its own interface labels.
- Direct links without attribution ask for the project, URL and goal. WordPress bookings require the URL. Other attributed links offer an optional initial answer without requiring a project selection or URL. Name, email and company are required.
- The verification window lasts ten minutes with a maximum of five attempts. A slot remains available until confirmation. The customer invitation includes the submitted URL for website checks. Attribution, check answers, job title and shared notes stay in private preparation and follow-up events.
- A single process serializes final checks and writes. SQLite enforces one reservation per start time. Google does not offer a conditional multi-event transaction. A concurrent direct edit in Calendar can race the last check.
- Save the two private busy events before inviting the guest. The meeting uses a separate title from the legacy Apps Script schedules. Failures trigger compensating deletes. A pending or partially removed reservation is cleaned up on restart or at the next minute tick.
- Google Calendar sends the only booking confirmation. Its description includes a short audience-specific agenda and a private management link. Later reminders include the same link. It uses a URL fragment and is submitted in a POST body. Anyone holding it can move or cancel the appointment, including recipients of a forwarded invitation. Opening the link alone changes nothing. A move creates a replacement before withdrawing the old booking. Reminders run at 24 hours and one hour when booked far enough in advance.
- On startup and every five minutes, check future bookings in Google Calendar before sending due reminders. Only an explicit decline from the booked email address cancels the meeting and releases both buffers. Failed reads defer reminders until the next check. Use the website for other changes, including rescheduling. Direct calendar edits are not synchronized. An unrelated calendar event can still be added manually. Keep old schedules and their script separate until existing legacy bookings are handled.
- SQLite stores application data including contact details and management tokens. Protect and back up the volume. Expired challenges are removed each minute and completed booking records after one day. Calendar events, Mailjet and backups have separate retention. Avoid request-body logging.

## Develop and verify

Use Node 22.23 or later and run these commands from the website root.

```sh
npm ci
npm test
PUBLIC_DIRECT_BOOKING=true npm run build
node test/preview.mjs
```

Open http://127.0.0.1:4387/ with a test address ending in @example.org. Only this local simulator prints its test links. It uses memory and simulates calendar and mail. AI is simulated unless SYNTHETIC_AI=1 with a configured API key. Check both languages, mobile navigation, email verification, rescheduling, cancellation and Luma. Run npm run build without the flag to check the static fallback.

## Google account setup

The internal web client uses http://127.0.0.1:53687/google/callback. Only the organizer authorizes Google. The server requests calendar.freebusy and calendar.events.owned. It has no mailbox read scope. Changing the account in a browser does not rotate the server credentials.

1. Save GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET from Bitwarden in .env.local with mode 0600. Neither credential belongs in a PUBLIC_ variable. Never commit or send credential files.
2. Run `node scripts/authorize.mjs ORGANIZER_EMAIL`, visit the printed loopback address on that computer and authorize the intended organizer. The program checks ownership and FreeBusy, then creates a private .env with a refresh token. It refuses to overwrite an existing .env.
3. Configure Mailjet and Turnstile below. For local Docker testing set ORIGIN in .env to http://127.0.0.1:8080 and run `docker compose up --build`. This contacts live services. Use a controlled test address.
4. To change organizer, preserve the old account until its bookings finish, use a fresh database and authorization, update the owner in the stack and use a new secret version. A revoked grant requires reauthorization. Remove superseded credentials only after verifying the replacement.

## Transactional mail

Use a verified Mailjet sender. Set MAILJET_FROM to its address and provide MAILJET_API_KEY and MAILJET_SECRET_KEY through private runtime configuration. With SECRETS_DIR set, mount both keys as files named after their variables alongside the Google credentials. Missing settings stop startup. The application uses [Mailjet Send API v3.1](https://dev.mailjet.com/docs/email-api/send-api-v3/send-api-v3-to-31) for verification codes and reminders with click and open tracking disabled. Calendar sends meeting invitations. There is no Gmail fallback. Existing OAuth grants retain their old permissions until replaced. Authorize a Calendar-only grant before retiring the old one.

## Email abuse protection

Create a Managed Cloudflare Turnstile widget for the exact hostname of ORIGIN. Use separate widgets for private loopback staging and production. Keep local hostnames off the production widget. Supply TURNSTILE_SITE_KEY at runtime and mount TURNSTILE_SECRET_KEY with the other server secrets. Live startup rejects missing or test keys. The loopback preview uses a dummy widget and simulated email.

The booking form loads Turnstile when the visitor requests a link. Both initial sends and resends require a fresh token. Siteverify must confirm success, the configured hostname and the action `code`. A token digest is consumed once locally for five minutes. When verification is unavailable the request fails before mail is sent.

Verification limits are three per address and twelve per client IP in 15 minutes, plus six per address and 48 per IP in 24 hours. Windows start with the first attempt.

The booking app allows 100 Mailjet attempts per UTC day (MAIL_DAILY_LIMIT). At most 80 can be verification codes. The remaining 20 (MAIL_RESERVED) are reserved for reminders, which can also use spare capacity. SQLite records attempts before delivery, including failed attempts. Restarting with the same database preserves the counter. Exhaustion returns HTTP 429 for interactive sends. Calendar invitations and other applications using the same Mailjet account are outside this limit. Monitor provider usage separately.

### Before enabling public booking

- [ ] Verify the form with the live widget, including resends. Check missing, invalid, expired and replayed tokens, wrong action or hostname and provider outages.
- [ ] Review the daily budget and monitor actual usage in Mailjet. The application cannot cap sends made directly with the key.
- [ ] Check bounce monitoring, sender authentication (SPF, DKIM and DMARC), data processing terms and the privacy notice for the selected services.
- [ ] Test delivery with a controlled mailbox for both appointment types. Confirm booking, rescheduling and cancellation still work.

## Deployment and proxy

See the [production stack and release runbook](ops/README.md).

The default static build omits the booking pages. The Docker build enables PUBLIC_DIRECT_BOOKING. Version reusable scripts under `ops/`. Keep populated configuration, host details and secret mappings outside version control. Run a single application replica with a persistent SQLite volume and backups.

For loopback HTTP, use TRUST_PROXY=0. The socket address controls limits and forwarded addresses are ignored. For HTTPS set TRUST_PROXY=1. Use TRUSTED_PROXY_IP for a stable immediate proxy address. On Swarm use TRUSTED_PROXY=tasks.gateway and follow the [gateway setup](ops/README.md#swarm-gateway-at-cutover). Configure only one trust source. Restrict ingress to that proxy and have it overwrite X-Real-IP with a single client IP on every request. Never pass through a client-provided header. Verify the peer address after container networking or NAT. Missing configuration prevents startup and unexpected peers or invalid headers get 403 on API requests. Test from two client addresses before cutover.

Homepage health is independent of Google availability. Monitor Calendar API failures separately. Follow the [production checks and rollback procedure](ops/DEPLOY.md) before routing traffic to a replacement service.

## Optional preparation after confirmation

The preparation chat and summary require the management secret of an active future booking. Opening the page does not send a chat message. The visitor starts the chat, reviews the draft and explicitly shares it. Only the approved text is saved to both private calendar descriptions and the booking payload. Treat management links as confidential. Rescheduling retains shared notes and invalidates the previous secret.

A configured OpenAI Responses API key also enables personalized confirmation and invitation paragraphs from the booking goal. No chat or company lookup is required for this. The form explains the use of free text. Choosing standard messages sends skipAI=yes and bypasses the writer for both messages, including resends. This choice is independent of the voluntary chat. No key means fixed templates and no chat option. Provider failure leaves booking available. Requests use store=false and default to gpt-5.4. No vector store is needed.

For local operation set OPENAI_API_KEY in the service environment. In Swarm the optional ops/appointment-ai.yml overlay mounts the external secret referenced by SECRET_OPENAI_API_KEY. Set ADVISOR_ENABLED=1 and this secret reference for both ops/provision.sh secrets and private/live stack provisioning. Keep these settings on subsequent stack updates. The private source file is OPENAI_API_KEY in SECRET_DIR. An image-only release does not add the secret mount. The base stack still works independently.
