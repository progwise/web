# Booking on progwise.net

The Docker build serves the static Astro output and a same-origin Node API. Both languages use the same calendar and SQLite database. Production serves direct booking on Swarm. The separate GitHub Pages fallback keeps the public Google booking links. Workshops always link to Luma.

## Project conversations and proposal requests

With PUBLIC_DIRECT_BOOKING=true, the two homepage links open /project/ or /de/project/ for the selected audience. Direct /book/ links still work. Workshops keep Luma registration.

Before the first chat, the visitor provides a name, business name and email address. A personal email link opens the chat in the browser where it is clicked. It expires after ten minutes and can be used once. The browser removes the fragment from the address bar and redeems the link through a POST only when the tab is visible and the document has focus. A background window waits for focus. The original ten-minute expiry still applies. The standalone booking form still uses a six-digit code. The name and company are self-reported. The server stores verified contacts in SQLite for 30 days. The tab uses sessionStorage for the random session token, conversation, project details, last reply and unsent chat draft, separately for each language and audience. Only the token digest is stored server-side. On reload the server checks the original expiry and returns the verified contact. Reload resumes chat without replaying mail, booking or model requests. Changing contacts clears this local state. With storage disabled the conversation works in memory only. After two hours, the visitor must verify again. Session actions always use the verified contact on the server. An introduction does not send a lead email or opt anyone into marketing.

Manage approved visitor-facing documents in the OpenAI project under Storage → Vector stores → progwise-knowledge. Attach new files to the store, wait for indexing and remove superseded versions. The server queries the configured store on each model turn. It sends the latest and previous masked visitor messages to vector search and passes up to five matching excerpts to the chat model. Among up to 20 candidates, the highest-ranked progwise-faq-de.md or progwise-faq-en.md passage matching the selected conversation language comes first if its score reaches 70% of the top score. The other passages retain search order. No Google Docs access, local reference files or deployment is needed for document updates. Search changes may take time to propagate. Empty or unavailable search results leave booking available without making unsupported claims. Only upload material suitable for visitors.

Set OPENAI_VECTOR_STORE_ID alongside the project key in .env.local for staging or in the server environment for direct execution. Switching stores requires deployment. The API key needs Responses and vector search access. Never expose it to site visitors.

Edit [the response instructions](server/response-instructions.md) to change the tone, examples and suggested questions in both languages. The server reads this file on startup. Rebuild and deploy the image after editing it. The <facts> section supplies approved facts even when the vector store has no results. Search excerpts supplement these facts. HTML comments and lines containing double-braced placeholders are omitted at startup. Keep the instructions free of credentials and private data. The structured response format, privacy checks and booking logic remain in code.

The server checks for matching runs of at least 14 words after normalising punctuation and case. A match triggers one rewrite if copied words cover 60% of the answer or reach 24 words in total. Overlapping matches count once. A failed rewrite cannot replace the original meeting note. A second copied draft is withheld. This is a guard against long verbatim passages, not a confidentiality guarantee.

The model selects the next question and choices using the Markdown conversation flow. Each turn carries the previous conversationStage (A understand, B qualify, C show relevance, D offer a call) separately from the project stage (new, existing, migration or unknown). The model can skip phases, answer concerns and resume preparation. Readiness highlights booking. Opening the picker automatically requires both an explicit request in the latest message and the model’s stage D and showSlots flags. Only the visitor can confirm a booking.

Production and staging select GPT-5.4 via ADVISOR_MODEL. Without this setting, the default is GPT-4.1 mini. Chat uses the Responses API with store=false and no tools. It sends language, audience, optional structured project details and project question/answer pairs, with the opening exchange and most recent 11 retained for longer chats. The server masks common email, URL and phone patterns and repeated contact fields. This cannot guarantee anonymity for free text. No private client documents belong in the prompt. Before public launch review processing terms, privacy notice, retention, access to the contacts table and API spending limits.

Visitors can type freely or choose suggested replies. The German chat starts with Sie and follows explicit requests to switch between du and Sie. The browser rebuilds the preference from saved replies before selecting the model context. Standalone requests about how to address the visitor are excluded from project summaries. The assistant can suggest a callback. The visitor reviews the request, adds a phone number and preferred time and explicitly sends it to info@progwise.net. Michael calls before preparing a written offer. The service never sends prices or commissions work. Booking uses Calendar availability and a separate explicit confirmation in the chat. The reviewed objective replaces the fixed agenda. A verified chat session needs no additional code for saving, proposals or booking. These actions have independent rate limits.

Save sends a private link to a 30-day snapshot of submitted answers. The chat asks returning visitors to verify the matching address. Reading or deleting a saved snapshot requires both its private link and a verified session for the matching email address. Resuming stops its optional three-day reminder. Saving again, requesting a proposal or booking with the same verified address stops outstanding conversation reminders for that address. Google mail retention and backups are separate.

## Preparing a call

After email verification, new conversations automatically use the verified work email domain for a separate GPT-5.4 search. The form explains this before submission. Only the domain, language and audience instructions go to web search. Known shared mail providers and resumed conversations skip this step. For verified public redirects, BUSINESS_DOMAINS in .env.local accepts comma-separated pairs such as old.example.org=new.example.org. Only the exact mapped domain is searched. Never infer a redirect from the company name. The service requires an HTTPS citation on the same host or its www equivalent. These questions are suggestions only. A visitor can choose another topic, correct the assumption, start typing immediately or book without waiting. An inconclusive search returns the standard opening. This is a separate billable operation.

The chat gathers facts for the call. The model extracts project status, reason for contact and technical details from free text and selections. The server asks for missing facts in the selected language. Greenfield projects skip current automation and repository questions. Migrations retain them even when only planned. Current and target technologies are collected separately. Quick choices toggle individual technologies in the editable draft. Visitors can combine several choices with free text and send one message for each stack. Visitors can skip technical questions or book at any point. Project details are optional and editable. Counts refer to production releases over the rolling last 7, 30 and 365 days. Blank means unknown. A zero is an explicit answer. Choosing no repository skips access, hosting and visibility. A project that is not live skips counts. Selected details appear in saved conversations, proposal requests and invitations for existing projects.

## Team selection

With BOOKING_TEAM unset, the primary calendar is offered under the generic name Progwise. To display named hosts, supply the complete roster through private BOOKING_TEAM JSON configuration. Include the active primary host with owner equal to CALENDAR_OWNER. Keep all existing host IDs and calendar mappings stable when upgrading an existing database, including retired hosts. Validate this before switching images.

Each profile needs an id, name and owner (calendar ID). For multiple profiles, supply business and technical ratings from 0 to 5. The highest relevant score wins. Mixed topics use the lower score. An inactive profile can omit its owner if it never held bookings. It can appear as an internal match on the private preparation block. Check availability, invitation and calendar permissions before activation. Standalone bookings use the primary calendar.

## Rules and ownership

- The company and developer calls share 16:30 and 18:30 in Asia/Nicosia every day. The browser displays the visitor's time zone. Minimum notice is four hours and the rolling window is 14 days.
- Each 20-minute Meet call needs an uninterrupted 110 minutes. Check Google FreeBusy and local reservations when showing times, sending a code and confirming. Busy intervals that just touch a boundary are allowed. A calendar error hides availability.
- Guests choose English or German for the conversation. The form language sets the default and controls the verification email. The chosen language controls the event title, agenda, management link destination and reminder text. Google controls its own interface labels.
- Both audiences choose existing software or a new project. The intake question and invitation agenda depend on that choice and the audience. Moving a booking preserves both choices. Older bookings without a project selection retain a neutral description.
- Each verification code lasts ten minutes and permits five attempts. No temporary reservation is made. The server requires name, email, company, professional URL and goal. The organizer and guest see the intake details in their calendar invitation.
- A single process serializes final checks and writes. SQLite enforces one reservation per start time. Google does not offer a conditional multi-event transaction. A concurrent direct edit in Calendar can race the last check.
- Save the two private busy events before inviting the guest. The meeting uses a separate title from the legacy Apps Script schedules. Failures trigger compensating deletes. A pending or partially removed reservation is cleaned up on restart or at the next minute tick.
- Google Calendar sends the only booking confirmation. Its description includes a short audience-specific agenda and a private management link. The project flow verifies a private email link. The standalone form verifies a code. Later reminders include the same link. It uses a URL fragment and is submitted in a POST body. Anyone holding it can move or cancel the appointment, including recipients of a forwarded invitation. Opening the link alone changes nothing. A move creates a replacement before withdrawing the old booking. Reminders run at 24 hours and one hour when booked far enough in advance.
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

Open http://127.0.0.1:4387/ with a test address ending in @example.org. Only this local simulator prints its test links and codes. It uses memory and sends nothing. Check both languages, mobile navigation, email verification, rescheduling, cancellation and Luma. Run npm run build without the flag to check the static fallback.

## Google account setup

The internal web client uses http://127.0.0.1:53687/google/callback. Only the organizer authorizes Google. The server requests calendar.freebusy and calendar.events.owned. It has no mailbox read scope. Changing the account in a browser does not rotate the server credentials.

1. Save GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET from Bitwarden in .env.local with mode 0600. Neither credential belongs in a PUBLIC_ variable. Never commit or send credential files.
2. Run `node scripts/authorize.mjs ORGANIZER_EMAIL`, visit the printed loopback address on that computer and authorize the intended organizer. The program checks ownership and FreeBusy, then creates a private .env with a refresh token. It refuses to overwrite an existing .env.
3. Configure Mailjet and Turnstile below. For local Docker testing set ORIGIN in .env to http://127.0.0.1:8080 and run `docker compose up --build`. This contacts live services. Use a controlled test address.
4. To change organizer, preserve the old account until its bookings finish, use a fresh database and authorization, update the owner in the stack and use a new secret version. A revoked grant requires reauthorization. Remove superseded credentials only after verifying the replacement.

## Transactional mail

Use a verified Mailjet sender. Set MAILJET_FROM to its address and provide MAILJET_API_KEY and MAILJET_SECRET_KEY through private runtime configuration. With SECRETS_DIR set, mount both keys as files named after their variables alongside the Google credentials. Missing settings stop startup. The application uses [Mailjet Send API v3.1](https://dev.mailjet.com/docs/email-api/send-api-v3/send-api-v3-to-31) for verification, saved links, reminders and proposal notifications with click and open tracking disabled. Calendar sends meeting invitations. There is no Gmail fallback. Existing OAuth grants retain their old permissions until replaced. Authorize a Calendar-only grant before retiring the old one.

## Email abuse protection

Create a Managed Cloudflare Turnstile widget for the exact hostname of ORIGIN. Use separate widgets for private loopback staging and production. Keep local hostnames off the production widget. Supply TURNSTILE_SITE_KEY at runtime and mount TURNSTILE_SECRET_KEY with the other server secrets. Live startup rejects missing or test keys. The loopback preview uses a dummy widget and simulated email.

The two forms load Turnstile when the visitor requests an email. Both initial sends and resends require a fresh token. Siteverify must confirm success, the configured hostname and the matching action (`code` or `project-code`). A token digest is consumed once locally for five minutes. When verification is unavailable the request fails before mail is sent.

Verification limits across both forms are three per address and twelve per client IP in 15 minutes, plus six per address and 48 per IP in 24 hours. Windows start with the first attempt.

The booking app allows 100 Mailjet attempts per UTC day (MAIL_DAILY_LIMIT). At most 80 can be unauthenticated verification messages. The remaining 20 (MAIL_RESERVED) are reserved for saved links, proposal notifications and reminders. Follow-ups can also use spare capacity. SQLite records attempts before delivery, including failed attempts. Restarting with the same database preserves the counter. Exhaustion returns HTTP 429 for interactive sends. Calendar invitations and other applications using the same Mailjet account are outside this limit. Monitor provider usage separately.

### Before enabling public booking

- [ ] Verify both forms with the live widget, including resends. Check missing, invalid, expired and replayed tokens, wrong action or hostname and provider outages.
- [ ] Review the daily budget and monitor actual usage in Mailjet. The application cannot cap sends made directly with the key.
- [ ] Check bounce monitoring, sender authentication (SPF, DKIM and DMARC), data processing terms and the privacy notice for the selected services.
- [ ] Test delivery and one-time links with a controlled mailbox for both appointment types. Confirm booking, rescheduling and cancellation still work.

## Deployment and proxy

See the [production stack and release runbook](ops/README.md).

The default static build omits the four booking routes. The Docker build enables PUBLIC_DIRECT_BOOKING. Version reusable scripts under `ops/`. Keep populated configuration, host details, roster and secret mappings outside version control. Run a single application replica with a persistent SQLite volume and backups.

For loopback HTTP, use TRUST_PROXY=0. The socket address controls limits and forwarded addresses are ignored. For HTTPS set TRUST_PROXY=1. Use TRUSTED_PROXY_IP for a stable immediate proxy address. On Swarm use TRUSTED_PROXY=tasks.gateway and follow the [gateway setup](ops/README.md#swarm-gateway-at-cutover). Configure only one trust source. Restrict ingress to that proxy and have it overwrite X-Real-IP with a single client IP on every request. Never pass through a client-provided header. Verify the peer address after container networking or NAT. Missing configuration prevents startup and unexpected peers or invalid headers get 403 on API requests. Test from two client addresses before cutover.

Homepage health is independent of Google availability. Monitor Calendar API failures separately. Follow the [production checks and rollback procedure](ops/DEPLOY.md) before routing traffic to a replacement service.
