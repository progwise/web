import { validateStore } from "../server/knowledge.mjs";
// Loopback only. No Google account or outgoing mail.
import { businessLookup } from "../server/business.mjs";
import { advisor } from "../server/advisor.mjs";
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
    if (to.endsWith("@example.org") && text.includes("#start="))
      console.log(
        "Simulated chat link:",
        text.split("\n").find((x) => x.startsWith(origin + "/")),
      );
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
  lookup:
    process.env.SYNTHETIC_AI === "1"
      ? businessLookup(process.env.OPENAI_API_KEY)
      : undefined,
  advise:
    process.env.SYNTHETIC_AI === "1"
      ? advisor(
          process.env.OPENAI_API_KEY,
          fetch,
          "gpt-5.4",
          validateStore(process.env.OPENAI_VECTOR_STORE_ID),
        )
      : async () => ({
          question: "What would you like to change first?",
          choices: ["Release faster", "Keep control"],
          brief: "Review our development process",
          ready: false,
        }),
  recipient: "info@example.org",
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
