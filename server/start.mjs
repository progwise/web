import { sales } from "./sales.mjs";
import { analytics } from "./analytics.mjs";
import { advisor } from "./advisor.mjs";
import { bookingWriter } from "./booking-writer.mjs";
import { readFileSync } from "node:fs";
import { turnstile } from "./turnstile.mjs";
import { bookings } from "./bookings.mjs";
import { mailjet } from "./mailjet.mjs";
import { google } from "./calendar.mjs";
import { website, proxyConfig } from "./http.mjs";

const env = { ...process.env };
if (env.SECRETS_DIR) {
  for (const name of [
    "TURNSTILE_SECRET_KEY",
    "MAILJET_API_KEY",
    "MAILJET_SECRET_KEY",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_REFRESH_TOKEN",
  ]) {
    env[name] = readFileSync(env.SECRETS_DIR + "/" + name, "utf8").trim();
  }
}
for (const name of [
  "ORIGIN",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GOOGLE_REFRESH_TOKEN",
  "CALENDAR_OWNER",
  "DB_PATH",
]) {
  if (!env[name]) throw Error("Missing " + name);
}
const origin = new URL(env.ORIGIN).origin;
if (
  !origin.startsWith("https://") &&
  !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
)
  throw Error("HTTPS required");
const proxy = proxyConfig(origin, env);
const calendar = { ...google(env), mail: mailjet(env) };

// Appointments booked through the retired chat can sit in a colleague's
// calendar. BOOKING_TEAM keeps those calendars reachable until they have passed.
const hosts = new Map([["primary", calendar]]);
for (const { id, owner } of JSON.parse(env.BOOKING_TEAM || "[]"))
  if (owner)
    hosts.set(
      id,
      owner === env.CALENDAR_OWNER
        ? calendar
        : google({ ...env, CALENDAR_OWNER: owner }),
    );

let apiKey = env.SECRETS_DIR ? undefined : env.OPENAI_API_KEY;
if (env.SECRETS_DIR && env.ADVISOR_ENABLED === "1") {
  apiKey = readFileSync(env.SECRETS_DIR + "/OPENAI_API_KEY", "utf8").trim();
}
const model = env.ADVISOR_MODEL || "gpt-5.4";
const stats = analytics(env.UMAMI_WEBSITE_ID);
const service = bookings({
  stats,
  advise: advisor(apiKey, fetch, model),
  writeBooking: bookingWriter(apiKey, fetch, model),
  hosts,
  captcha: turnstile(env),
  dailyMailLimit: Number(env.MAIL_DAILY_LIMIT ?? 100),
  mailReserve:
    env.MAIL_RESERVED === undefined ? undefined : Number(env.MAIL_RESERVED),
  file: env.DB_PATH,
  origin,
  calendar,
});
void service
  .maintain()
  .catch(() => console.error("Initial maintenance failed, will retry"));
setInterval(
  () => service.maintain().catch(() => console.error("Maintenance failed")),
  60000,
);
website(
  service,
  origin,
  proxy,
  "dist",
  stats,
  sales(env.UMAMI_WEBSITE_ID),
).listen(8080);
