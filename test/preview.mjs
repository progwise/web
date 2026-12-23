import { bookingWriter } from "../server/booking-writer.mjs";
import { updatedNotes } from "../server/calendar.mjs";
// Loopback only. No Google account or outgoing mail.
import { advisor } from "../server/advisor.mjs";
import { bookings } from "../server/bookings.mjs";
import { website } from "../server/http.mjs";
const port = Number(process.env.PREVIEW_PORT || 4387);
const origin = "http://127.0.0.1:" + port;
const simulatedEvents = new Map();
const calendar = {
  declined: async () => false,
  busy: async () => [],
  insert: async (event) => simulatedEvents.set(event.id, event),
  remove: async (id) => simulatedEvents.delete(id),
  shareNotes: async (id, start, previous, notes) => {
    for (const suffix of ["a", "b"]) {
      const event = simulatedEvents.get(id + suffix);
      event.description = updatedNotes(event.description, previous, notes);
    }
  },
  mail: async (to, subject, text) => {
    if (to.endsWith("@example.org") && text.includes("#confirm="))
      console.log(
        "Simulated confirmation:",
        text.split("\n").find((x) => x.startsWith(origin + "/")),
      );
    if (to.endsWith("@example.org") && /^\d{6}/.test(text))
      console.log("Simulated code:", text.slice(0, 6));
  },
};
const service = bookings({
  writeBooking:
    process.env.SYNTHETIC_AI === "1"
      ? bookingWriter(process.env.OPENAI_API_KEY, fetch, "gpt-5.4")
      : null,
  file: ":memory:",
  // Cloudflare test widget for the loopback preview with simulated mail only.
  captcha: {
    sitekey: "1x00000000000000000000AA",
    verify: async (token) => token.includes("DUMMY"),
  },
  calendar,
  origin,
  advise:
    process.env.SYNTHETIC_AI === "1"
      ? advisor(process.env.OPENAI_API_KEY, fetch, "gpt-5.4")
      : async ({ preparationTopic, lang, turns, summarize }) =>
          summarize
            ? {
                summary: turns
                  .map((t, i) => {
                    const headings =
                      lang === "de"
                        ? ["Anliegen", "Aktueller Ablauf", "Offene Frage"]
                        : ["Goal", "Current workflow", "Open question"];
                    return (headings[i] ? headings[i] + "\n" : "") + t.answer;
                  })
                  .join("\n\n")
                  .slice(0, 1500),
              }
            : {
                question:
                  preparationTopic && turns.length >= 3
                    ? lang === "de"
                      ? "Ich fasse Ihre Angaben jetzt zusammen."
                      : "I’ll summarise your answers now."
                    : preparationTopic
                      ? lang === "de"
                        ? turns.length === 1
                          ? "Wie lösen Sie diese Aufgabe heute?"
                          : "Welche konkrete Frage möchten Sie im Gespräch klären?"
                        : "How do you handle this today?"
                      : "What would you like to change first?",
                choices: ["Release faster", "Keep control"],
                brief: "Review our development process",
                ready: !!preparationTopic && turns.length >= 3,
              },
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
