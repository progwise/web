import { bookings } from "./bookings.mjs";
import { google } from "./calendar.mjs";
import { website } from "./http.mjs";

import { readFileSync } from "node:fs";
const env = { ...process.env };
if (env.SECRETS_DIR) {
  for (const name of [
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
const calendar = google(env);
await calendar.busy(Date.now());
const service = bookings({ file: env.DB_PATH, origin, calendar });
await service.maintain();
setInterval(
  () => service.maintain().catch(() => console.error("Maintenance failed")),
  60000,
);
website(service, origin, env.TRUST_PROXY === "1").listen(8080);
