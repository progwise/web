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
  calendar,
  origin,
  recipient: "info@example.org",
});
website(service, origin).listen(port, "127.0.0.1", () => console.log(origin));
