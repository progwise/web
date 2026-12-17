# Booking on progwise.net

The Docker build serves the static Astro output and a same-origin Node API. Both languages use the same calendar and SQLite database. The regular GitHub Pages build keeps the public Google booking links while staging is evaluated. Workshops always link to Luma.

## Project conversations and proposal requests

With PUBLIC_DIRECT_BOOKING=true, the two homepage links open /project/ or /de/project/ for the selected audience. Direct /book/ links still work. Workshops keep Luma registration.

Before the first chat, the visitor provides a name, business name and email address. A personal email link opens the chat in the browser where it is clicked. It expires after ten minutes and can be used once. The browser removes the fragment from the address bar and redeems the link through a POST when the tab is visible. The standalone booking form still uses a six-digit code. The name and company are self-reported. The server stores verified contacts in SQLite for 30 days. The tab uses sessionStorage for the random session token, conversation, project details, last reply and unsent chat draft, separately for each language and audience. Only the token digest is stored server-side. On reload the server checks the original expiry and returns the verified contact. Reload resumes chat without replaying mail, booking or model requests. Changing contacts clears this local state. With storage disabled the conversation works in memory only. After two hours, the visitor must verify again. Session actions always use the verified contact on the server. An introduction does not send a lead email or opt anyone into marketing.

Manage approved visitor-facing documents in the OpenAI project under Storage → Vector stores → progwise-knowledge. Attach new files to the store, wait for indexing and remove superseded versions. The server queries the configured store on each model turn. It sends the latest and previous masked visitor messages to vector search and passes up to five matching excerpts to the chat model. Among up to 20 candidates, the highest-ranked progwise-faq-de.md or progwise-faq-en.md passage matching the selected conversation language comes first if its score reaches 70% of the top score. The other passages retain search order. No Google Docs access, local reference files or deployment is needed for document updates. Search changes may take time to propagate. Empty or unavailable search results leave booking available without making unsupported claims. Only upload material suitable for visitors.

Set OPENAI_VECTOR_STORE_ID alongside the project key in .env.local for staging or in the server environment for direct execution. Switching stores requires deployment. The API key needs Responses and vector search access. Never expose it to site visitors.

Edit [the response instructions](server/response-instructions.md) to change the tone, examples and suggested questions in both languages. The server reads this file on startup. Rebuild and deploy the image after editing it. The <facts> section supplies approved facts even when the vector store has no results. Search excerpts supplement these facts. HTML comments and lines containing double-braced placeholders are omitted at startup. Keep the instructions free of credentials and private data. The structured response format, privacy checks and booking logic remain in code.

The server checks for matching runs of at least 14 words after normalising punctuation and case. A match triggers one rewrite if copied words cover 60% of the answer or reach 24 words in total. Overlapping matches count once. A failed rewrite cannot replace the original meeting note. A second copied draft is withheld. This is a guard against long verbatim passages, not a confidentiality guarantee.

The model selects the next question and choices using the Markdown conversation flow. Each turn carries the previous conversationStage (A understand, B qualify, C show relevance, D offer a call) separately from the project stage (new, existing, migration or unknown). The model can skip phases, answer concerns and resume preparation. Readiness highlights booking. Opening the picker automatically requires both an explicit request in the latest message and the model’s stage D and showSlots flags. Only the visitor can confirm a booking.

The staging overlay selects GPT-5.4 via ADVISOR_MODEL. Without this setting, the default is GPT-4.1 mini. Chat uses the Responses API with store=false and no tools. It sends language, audience, optional structured project details and project question/answer pairs, with the opening exchange and most recent 11 retained for longer chats. The server masks common email, URL and phone patterns and repeated contact fields. This cannot guarantee anonymity for free text. No private client documents belong in the prompt. Before public launch review processing terms, privacy notice, retention, access to the contacts table and API spending limits.

Visitors can type freely or choose suggested replies. The German chat starts with Sie and follows explicit requests to switch between du and Sie. The browser rebuilds the preference from saved replies before selecting the model context. Standalone requests about how to address the visitor are excluded from project summaries. The assistant can suggest a callback. The visitor reviews the request, adds a phone number and preferred time and explicitly sends it to info@progwise.net. Michael calls before preparing a written offer. The service never sends prices or commissions work. Booking uses Calendar availability and a separate explicit confirmation in the chat. The reviewed objective replaces the fixed agenda. A verified chat session needs no additional code for saving, proposals or booking. These actions have independent rate limits.

Save sends a private link to a 30-day snapshot of submitted answers. The chat asks returning visitors to verify the matching address. Reading or deleting a saved snapshot requires both its private link and a verified session for the matching email address. Resuming stops its optional three-day reminder. Saving again, requesting a proposal or booking with the same verified address stops outstanding conversation reminders for that address. Google mail retention and backups are separate.

## Preparing a call

After email verification, new conversations automatically use the verified work email domain for a separate GPT-5.4 search. The form explains this before submission. Only the domain, language and audience instructions go to web search. Known shared mail providers and resumed conversations skip this step. For verified public redirects, BUSINESS_DOMAINS in .env.local accepts comma-separated pairs such as old.example.org=new.example.org. Only the exact mapped domain is searched. Never infer a redirect from the company name. The service requires an HTTPS citation on the same host or its www equivalent. These questions are suggestions only. A visitor can choose another topic, correct the assumption, start typing immediately or book without waiting. An inconclusive search returns the standard opening. This is a separate billable operation.

The chat gathers facts for the call. The model extracts project status, reason for contact and technical details from free text and selections. The server asks for missing facts in the selected language. Greenfield projects skip current automation and repository questions. Migrations retain them even when only planned. Current and target technologies are collected separately. Quick choices toggle individual technologies in the editable draft. Visitors can combine several choices with free text and send one message for each stack. Visitors can skip technical questions or book at any point. Project details are optional and editable. Counts refer to production releases over the rolling last 7, 30 and 365 days. Blank means unknown. A zero is an explicit answer. Choosing no repository skips access, hosting and visibility. A project that is not live skips counts. Selected details appear in saved conversations, proposal requests and invitations for existing projects.

## Team selection

The model classifies the conversation as business, technical, mixed or unclear. The server keeps this assessment with the verified session and chooses the active profile with the highest relevant rating. Mixed topics use the lower of the two ratings. Michael Vogt is the only bookable host. A closer internal match such as Patricia for a business topic appears only on the private preparation block. Creating a calendar does not enable bookings.

BOOKING_TEAM accepts a JSON array of additional profiles with id, name, owner (Google calendar ID), technical and business ratings from 0 to 5 and an optional active boolean. Use patricia as the id to replace the internal profile when authorized. Verify the authorized Google account can check free/busy, create events with Meet and manage invitations on that calendar before activation. A separate calendar does not reflect the person's other commitments automatically. Keep stable ids and calendar mappings for booked events even when disabling future recommendations with active=false. The shared two-slot daily limit remains in effect. Standalone bookings and legacy events stay on the primary calendar.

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

Open http://127.0.0.1:4387/ with a test address ending in @example.org. Only this local simulator prints its test links and codes. It uses memory and sends nothing. Check both languages, mobile navigation, email verification, rescheduling, cancellation and Luma. Run npm run build without the flag to check the static fallback.

## Google account setup

The Cloud project is progwise-web. The internal web client uses http://127.0.0.1:53687/google/callback. Only the organizer authorizes Google. The server requests calendar.freebusy, calendar.events.owned and gmail.send. It has no mailbox read scope. Changing the account in a browser does not rotate the server credentials.

1. Save GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET from Bitwarden in .env.local with mode 0600. Neither credential belongs in a PUBLIC_ variable. Never commit or send credential files.
2. Run `node scripts/authorize.mjs`, visit the printed loopback address on that computer and authorize the intended organizer. The program checks ownership and FreeBusy, then creates a private .env with a refresh token. It refuses to overwrite an existing .env.
3. For local Docker testing set ORIGIN in .env to http://127.0.0.1:8080 and run `docker compose up --build`. This contacts live services. Use a controlled test address.
4. To change organizer, preserve the old account until its bookings finish, use a fresh database and authorization, update the owner in the stack and use a new secret version. A revoked grant requires reauthorization. Remove superseded credentials only after verifying the replacement.

## Private Hetzner staging

Use unique tags for each build. The worker builds from an allowlist that excludes environment files. The manager receives secret values on SSH standard input. Existing secret versions are reused. The service has one replica pinned to the worker with stop-first updates and a persistent local volume. Do not scale horizontally with this database.

```sh
bash deploy/build.sh chat-v1
node deploy/stage.mjs chat-v1 v1 v1
ssh gai-node-manager-001 docker stack ps progwise-stage
bash deploy/tunnel.sh
```

The optional third staging argument is the OpenAI secret version. Set OPENAI_API_KEY in the owner-only ignored .env.local before creating a new version. Keep the third argument for AI chat. Without it, model replies are unavailable. Never pass a key on the command line.

The staging stack publishes no ports or Caddy labels. The tunnel discovers the healthy task and forwards http://127.0.0.1:4388/ to its gateway bridge address on port 8080 over SSH. Refresh the tunnel after task replacement. Staging emails reference the loopback address and must only be used by the tester. Confirm real Calendar availability, Meet creation, emails, movement and cleanup before launch.

Production needs an approved Caddy route and canonical HTTPS origin, a separate persistent volume, backups, and monitoring of failed mail and token refreshes. If enabling TRUST_PROXY, restrict ingress to a trusted proxy that overwrites X-Real-IP. Preserve the current Pages deployment until acceptance. Disable legacy public schedules at cutover so the old links cannot bypass the full availability check. Do not run two independent booking databases against the same production times. Roll back the image using the previous immutable tag while retaining the volume and compatible secrets.
