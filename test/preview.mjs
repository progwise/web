// Loopback only. No Google account or outgoing mail.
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
  calendar,
  origin,
  advise:
    process.env.SYNTHETIC_AI === "1"
      ? advisor(process.env.OPENAI_API_KEY)
      : async () => ({
          question: "What would you like to change first?",
          choices: ["Release faster", "Keep control"],
          brief: "Review our development process",
          ready: false,
        }),
  recipient: "info@example.org",
});
website(service, origin).listen(port, "127.0.0.1", () => console.log(origin));
