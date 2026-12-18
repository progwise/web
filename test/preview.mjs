// Loopback only. No Google account or outgoing mail.
import { bookings } from "../server/bookings.mjs";
import { website } from "../server/http.mjs";
const port = Number(process.env.PREVIEW_PORT || 4387);
const origin = "http://127.0.0.1:" + port;
const calendar = {
  declined: async () => false,
  busy: async () => [],
  insert: async () => {},
  remove: async () => {},
  mail: async (to, subject, text) => {
    if (to.endsWith("@example.org") && /^\d{6}/.test(text))
      console.log("Simulated code:", text.slice(0, 6));
  },
};
const service = bookings({
  file: ":memory:",
  // Cloudflare test widget for the loopback preview with simulated mail only.
  captcha: {
    sitekey: "1x00000000000000000000AA",
    verify: async (token) => token.includes("DUMMY"),
  },
  calendar,
  origin,
});
// Cloudflare returns the same dummy token for each test widget. Give it
// a unique suffix here so repeated simulated sends can exercise the UI.
const preview = {
  request(action, body, ip) {
    if (typeof body.captcha === "string" && body.captcha.includes("DUMMY"))
      body.captcha += crypto.randomUUID();
    return service.request(action, body, ip);
  },
};
website(preview, origin).listen(port, "127.0.0.1", () => console.log(origin));
