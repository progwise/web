# Booking on progwise.net

The Docker build serves the static Astro output and a same-origin Node API. Both languages use the same calendar and SQLite database. The regular GitHub Pages build keeps the public Google booking links while staging is evaluated. Workshops always link to Luma.

## Project conversations and proposal requests

With PUBLIC_DIRECT_BOOKING=true, the two homepage links open /project/ or /de/project/ with the relevant audience. The direct /book/ links still work. Workshops keep their Luma registration. The first three prompts cover motivation, perspective and project stage. Visitors can use selectable replies, free text or skip. The guided path works without an API key or when a model request fails.

The optional OpenAI Responses integration uses GPT-4.1 mini with store=false and no tools. Only the language, audience and project question/answer pairs are sent. Contact forms, private links, appointment data and proposal fields stay outside model calls. The server masks common email, URL and phone patterns in free text. This cannot guarantee anonymity. Visitors can opt out before answering. Never put private client material into the prompt. Before public launch, review the data processing terms, privacy notice, provider retention and spending limits.

The assistant can suggest a proposal. Visitors can request one at any stage. They review the brief and enter contact details, preferred callback period and time zone. Verification sends the approved request to info@progwise.net for Michael to call back. It does not create an appointment, commission work or send an offer. Check mailbox delivery before public launch.

Saving requires email verification. A separate private link opens a 30-day snapshot of submitted answers including proposal questions. Unsaved form edits and contact fields are excluded. Anyone holding the link can read or delete the snapshot. Resuming stops its optional three-day reminder. Saving again, requesting a proposal or booking with the same verified address stops outstanding conversation reminders for that address. Older saved links expire individually. Google mail retention and backups are separate.

Only the booking service supplies available times. Session storage transfers the selected time and editable objective to the booking page. The conversation path uses the reviewed objective in place of a fixed agenda. User-entered text stays in the language supplied. The site language and call language can differ.

## Rules and ownership

- The company and developer calls share 16:30 and 18:30 in Asia/Nicosia every day. The browser displays the visitor's time zone. Minimum notice is four hours and the rolling window is 14 days.
- Each 20-minute Meet call needs an uninterrupted 110 minutes. Check Google FreeBusy and local reservations when showing times, sending a code and confirming. Busy intervals that just touch a boundary are allowed. A calendar error hides availability.
- Guests choose English or German for the conversation. The form language sets the default and controls the verification email. The chosen language controls the event title, agenda, management link destination and reminder text. Google controls its own interface labels.
- Both audiences choose existing software or a new project. The intake question and invitation agenda depend on that choice and the audience. Moving a booking preserves both choices. Older bookings without a project selection retain a neutral description.
- Each verification code lasts ten minutes and permits five attempts. No temporary reservation is made. The server requires name, email, company, professional URL and goal. The organizer and guest see the intake details in their calendar invitation.
- A single process serializes final checks and writes. SQLite enforces one reservation per start time. Google does not offer a conditional multi-event transaction. A concurrent direct edit in Calendar can race the last check.
- Save the two private busy events before inviting the guest. The meeting uses a separate title from the legacy Apps Script schedules. Failures trigger compensating deletes. A pending or partially removed reservation is cleaned up on restart or at the next minute tick.
- Google Calendar sends the only booking confirmation. Its description includes a short audience-specific agenda and a private management link. The verification code still precedes booking. Later reminders include the same link. It uses a URL fragment and is submitted in a POST body. Anyone holding it can move or cancel the appointment, including recipients of a forwarded invitation. Opening the link alone changes nothing. A move creates a replacement before withdrawing the old booking. Reminders run at 24 hours and one hour when booked far enough in advance.
- On startup and every five minutes, check future bookings in Google Calendar before sending due reminders. Only an explicit decline from the booked email address cancels the meeting and releases both buffers. Failed reads defer reminders until the next check. Use the website for other changes, including rescheduling. Direct calendar edits are not synchronized. An unrelated calendar event can still be added manually. Keep old schedules and their script separate until existing legacy bookings are handled.
- SQLite stores application data including contact details and management tokens. Protect and back up the volume. Expired challenges are removed each minute and completed booking records after one day. Calendar events, Gmail and backups have separate retention. Avoid request-body logging.

## Develop and verify

Use Node 22.23 or later and run these commands from the website root.

```sh
npm ci
npm test
PUBLIC_DIRECT_BOOKING=true npm run build
node test/preview.mjs
```

Open http://127.0.0.1:4387/ with a test address ending in @example.org. Only this local simulator prints its test codes. It uses memory and sends nothing. Check both languages, mobile navigation, email verification, rescheduling, cancellation and Luma. Run npm run build without the flag to check the static fallback.

## Google account setup

The Cloud project is progwise-web. The internal web client uses http://127.0.0.1:53687/google/callback. Only the organizer authorizes Google. The server requests calendar.freebusy, calendar.events.owned and gmail.send. It has no mailbox read scope. Changing the account in a browser does not rotate the server credentials.

1. Save GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET from Bitwarden in .env.local with mode 0600. Neither credential belongs in a PUBLIC_ variable. Never commit or send credential files.
2. Run `node scripts/authorize.mjs`, visit the printed loopback address on that computer and authorize the intended organizer. The program checks ownership and FreeBusy, then creates a private .env with a refresh token. It refuses to overwrite an existing .env.
3. For local Docker testing set ORIGIN in .env to http://127.0.0.1:8080 and run `docker compose up --build`. This contacts live services. Use a controlled test address.
4. To change organizer, preserve the old account until its bookings finish, use a fresh database and authorization, update the owner in the stack and use a new secret version. A revoked grant requires reauthorization. Remove superseded credentials only after verifying the replacement.

## Private Hetzner staging

Use unique tags for each build. The worker builds from an allowlist that excludes environment files. The manager receives secret values on SSH standard input. Existing secret versions are reused. The service has one replica pinned to the worker with stop-first updates and a persistent local volume. Do not scale horizontally with this database.

```sh
bash deploy/build.sh project-v3
node deploy/stage.mjs project-v3 v1 v1
ssh gai-node-manager-001 docker stack ps progwise-stage
bash deploy/tunnel.sh
```

The optional third staging argument is the OpenAI secret version. Set OPENAI_API_KEY in the owner-only ignored .env.local before creating a new version. Omit the third argument to deploy without AI. Never pass a key on the command line.

The staging stack publishes no ports or Caddy labels. The tunnel discovers the healthy task and forwards http://127.0.0.1:4388/ to its gateway bridge address on port 8080 over SSH. Refresh the tunnel after task replacement. Staging emails reference the loopback address and must only be used by the tester. Confirm real Calendar availability, Meet creation, emails, movement and cleanup before launch.

Production needs an approved Caddy route and canonical HTTPS origin, a separate persistent volume, backups, and monitoring of failed mail and token refreshes. If enabling TRUST_PROXY, restrict ingress to a trusted proxy that overwrites X-Real-IP. Preserve the current Pages deployment until acceptance. Disable legacy public schedules at cutover so the old links cannot bypass the full availability check. Do not run two independent booking databases against the same production times. Roll back the image using the previous immutable tag while retaining the volume and compatible secrets.
