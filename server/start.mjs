import { turnstile } from "./turnstile.mjs";
import { validateStore } from "./knowledge.mjs";
import { businessLookup } from "./business.mjs";
import { advisor } from "./advisor.mjs";
import { bookings } from "./bookings.mjs";
import { mailjet } from "./mailjet.mjs";
import { google } from "./calendar.mjs";
import { website, proxyConfig } from "./http.mjs";

import { readFileSync } from "node:fs";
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

const apiKey =
  env.SECRETS_DIR && env.ADVISOR_ENABLED === "1"
    ? readFileSync(env.SECRETS_DIR + "/OPENAI_API_KEY", "utf8").trim()
    : env.OPENAI_API_KEY;
const members = JSON.parse(env.BOOKING_TEAM || "[]").map(
  ({ owner, ...profile }) => {
    if (!owner && profile.active === false) return profile;
    if (!owner || !/^[^@ ]+@[^@ ]+$/.test(owner))
      throw Error("Missing team calendar");
    return {
      ...profile,
      calendar:
        owner === env.CALENDAR_OWNER
          ? calendar
          : google({ ...env, CALENDAR_OWNER: owner }),
    };
  },
);
const service = bookings({
  members,
  captcha: turnstile(env),
  dailyMailLimit: Number(env.MAIL_DAILY_LIMIT ?? 100),
  mailReserve:
    env.MAIL_RESERVED === undefined ? undefined : Number(env.MAIL_RESERVED),
  file: env.DB_PATH,
  origin,
  calendar,
  recipient: "info@progwise.net",
  advise: advisor(
    apiKey,
    fetch,
    env.ADVISOR_MODEL,
    apiKey ? validateStore(env.OPENAI_VECTOR_STORE_ID) : undefined,
  ),
  lookup: businessLookup(apiKey, fetch, env.BUSINESS_DOMAINS),
});
void service
  .maintain()
  .catch(() => console.error("Initial maintenance failed, will retry"));
setInterval(
  () => service.maintain().catch(() => console.error("Maintenance failed")),
  60000,
);
website(service, origin, proxy).listen(8080);
