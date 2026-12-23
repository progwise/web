import {
  displayAppointment,
  setupPreparation,
  noteRecipient,
} from "./appointment";
import { timePicker } from "./time-picker.mjs";
import { markRequest, requestedHere } from "./booking-confirmation.mjs";
import { bookingCopy } from "../../server/booking-copy.mjs";
import { offerContactMemory } from "./contact-memory.mjs";
import { entryContext } from "../../server/booking-context.mjs";
import { challenge } from "./turnstile.js";
const de = document.documentElement.lang === "de";
const t = (en: string, german: string) => (de ? german : en);
const el = (id: string) => document.getElementById(id)!;
const defaultTitle = el("booking-title").textContent;
const choose = el("choose") as HTMLFormElement;
const verify = el("verify");
const language = el("language") as HTMLAnchorElement;
const formatter = new Intl.DateTimeFormat(de ? "de-DE" : "en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
let type =
  new URLSearchParams(location.search).get("type") === "developer"
    ? "developer"
    : "company";
const project = choose.querySelector<HTMLSelectElement>(
  'select[name="project"]',
)!;
const entry = entryContext(location.search, location.hash);
const copy = bookingCopy(entry, de ? "de" : "en");
const websiteCheck = entry.source?.startsWith("wp-");
const goalLabel = el("goal-label");
const defaultGoal = goalLabel.textContent;
function updateGoal() {
  const company = type === "company";
  if (copy) {
    goalLabel.textContent = copy.question + (quick ? " (optional)" : "");
  } else if (project.value === "existing") {
    goalLabel.textContent = company
      ? t(
          "What would you like to change in your software, and what’s stopping you?",
          "Was möchten Sie an Ihrer Software ändern und was hindert Sie daran?",
        )
      : t(
          "Where does your client’s current development process need improvement?",
          "Wo möchten Sie den Entwicklungsprozess im bestehenden Kundenprojekt verbessern?",
        );
  } else if (project.value === "migration") {
    goalLabel.textContent = t(
      "What are you migrating from and what are you considering moving to?",
      "Welche Technologien nutzen Sie heute und welche kommen für die Migration infrage?",
    );
  } else if (project.value === "new") {
    goalLabel.textContent = company
      ? t(
          "What should the first version make easier for your team?",
          "Was soll die erste Version Ihrem Team erleichtern?",
        )
      : t(
          "What would you like to establish from day one in your new client project?",
          "Was möchten Sie im neuen Kundenprojekt von Anfang an festlegen?",
        );
  } else goalLabel.textContent = defaultGoal;
}
project.addEventListener("change", updateGoal);

const confirmation = /^#confirm=([a-f0-9]{40})[.]([a-f0-9]{40})$/.exec(
  location.hash,
);
let secret =
  confirmation || location.hash.startsWith("#check=")
    ? ""
    : location.hash.slice(1);
const quick = !!copy && !websiteCheck;
if (quick && !secret) {
  project.disabled = true;
  project.closest("label")!.hidden = true;
  el("website-field").remove();
  const answer = choose.querySelector("textarea")!;
  answer.name = "initialAnswer";
  answer.required = false;
  answer.maxLength = 600;
}
if (copy && !secret) {
  if (copy.notice) {
    el("check-notice").textContent = copy.notice;
    el("check-notice").hidden = false;
  }
  if (entry.source?.startsWith("pforte-")) project.value = "existing";
  updateGoal();
}
const rememberContact =
  confirmation || secret
    ? null
    : offerContactMemory(choose, el("contact-memory"));
if (websiteCheck && !secret) {
  const field = el("website-field");
  const input = field.querySelector("input")!;
  choose.prepend(field);
  el("website-label").textContent = t(
    "Which website should we review together?",
    "Welche Website sollen wir gemeinsam prüfen?",
  );
  input.placeholder = t("https://example.com", "https://beispiel.de");
  input.addEventListener("change", () => {
    const address = input.value.trim();
    if (/^[^\s/:?#@]+\.[^\s/:?#@]+(?:[/?#]|$)/.test(address))
      input.value = "https://" + address;
  });
  project.value = "existing";
}
let start = 0;
let callLanguage = "";
let working = false;
function render(step: string, heading: string, status = "", when = 0) {
  el("booking-intro").hidden = el("booking-story").hidden = step === "manage";
  for (const name of ["choose", "verify", "manage", "retry", "finish"])
    el(name).hidden = name !== step;
  el("step").textContent = heading;
  el("status").textContent = status;
  el("selection").textContent = when
    ? formatter.format(when) + " · " + formatter.resolvedOptions().timeZone
    : "";
  el("spoken").textContent =
    when || (secret && step === "choose")
      ? callLanguage === "de"
        ? t("Call in German", "Gespräch auf Deutsch")
        : t("Call in English", "Gespräch auf Englisch")
      : "";
  el("context").textContent =
    when || (secret && step === "choose")
      ? project.selectedOptions[0]?.value
        ? project.selectedOptions[0].textContent
        : ""
      : "";
  el("audience").textContent =
    type === "company"
      ? t(
          "Software consultation for companies",
          "Softwareberatung für Unternehmen",
        )
      : t(
          "Our development process for independent developers and agencies",
          "Unser Entwicklungsprozess für selbstständige Entwickler und Agenturen",
        );
  const pageTitle = el("booking-title");
  pageTitle.textContent = copy && !secret ? copy.title : defaultTitle;
  if (copy && !secret) el("audience").textContent = copy.intro;
  language.search = "?type=" + type;
  if (!secret && entry.source) language.search += "&source=" + entry.source;
  language.hash = secret || (entry.check ? "check=" + entry.check : "");
}
async function api(action: string, body: object = {}) {
  const res = await fetch("/api/" + action, {
    signal: AbortSignal.timeout(60000),
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw res.status;
  return res.json();
}
async function run(fn: () => Promise<void>) {
  if (working) return;
  working = true;
  const buttons = document.querySelectorAll("main button");
  buttons.forEach((b) => b.setAttribute("disabled", ""));
  try {
    await fn();
  } catch (status) {
    if (status === 422) {
      const message = t(
        "The security check failed. Please try again.",
        "Die Sicherheitsprüfung ist fehlgeschlagen. Bitte versuchen Sie es erneut.",
      );
      if (verify.hidden) el("status").textContent = message;
      else showFeedback(message);
      return;
    }
    const message =
      status === 410
        ? t(
            "This link has expired or was already used. Check your inbox for an invitation before booking again.",
            "Der Link ist abgelaufen oder wurde schon verwendet. Bitte prüfen Sie vor einer neuen Buchung, ob Sie bereits eine Einladung erhalten haben.",
          )
        : status === 409
          ? t(
              "That time has just become unavailable. Please choose another.",
              "Dieser Termin ist inzwischen belegt. Bitte wählen Sie einen anderen.",
            )
          : status === 403
            ? t(
                "Please reload this page and try again.",
                "Bitte laden Sie die Seite neu und versuchen Sie es noch einmal.",
              )
            : status === 429
              ? t(
                  "Too many requests. Try again later.",
                  "Zu viele Anfragen. Bitte versuchen Sie es später erneut.",
                )
              : status === 400
                ? t(
                    "Please check your details. Include https:// in the website address.",
                    "Bitte prüfen Sie Ihre Angaben und geben Sie die Website mit https:// an.",
                  )
                : status === 404
                  ? t(
                      "This booking link is no longer valid.",
                      "Dieser Buchungslink ist nicht mehr gültig.",
                    )
                  : t(
                      "Could not verify the booking status. Check your email before retrying.",
                      "Der Buchungsstatus konnte nicht geprüft werden. Prüfen Sie vor einem erneuten Versuch Ihre E-Mails.",
                    );
    if (
      (confirmation && !secret) ||
      !verify.hidden ||
      status === 409 ||
      status === 404 ||
      ![403, 400, 429].includes(Number(status))
    )
      render("retry", t("Booking", "Buchung"), message);
    else el("status").textContent = message;
    el("status").focus();
  } finally {
    working = false;
    buttons.forEach((b) => b.removeAttribute("disabled"));
  }
}
async function times() {
  render(
    "",
    t("Choose a time", "Termin wählen"),
    t("Checking availability…", "Verfügbarkeit wird geprüft …"),
  );
  const { slots } = await api("slots", secret ? { secret } : {});
  if (!slots.length) {
    render(
      "retry",
      t("No times available", "Keine freien Termine"),
      t("Please check again later.", "Bitte schauen Sie später wieder vorbei."),
    );
    return;
  }
  const picker = el("times");
  timePicker(picker, slots);
  function updateFields() {
    const waiting = !picker.querySelector("input:checked");
    const fields = choose.querySelector<HTMLFieldSetElement>("#fields");
    if (fields) fields.hidden = fields.disabled = waiting;
    el("submit").hidden = waiting;
  }
  picker.onchange = updateFields;
  updateFields();
  if (secret) {
    document.getElementById("website-field")?.remove();
    document.getElementById("fields")?.remove();
    el("submit").textContent = t("Confirm new time", "Neuen Termin bestätigen");
  }
  render("choose", t("Choose a time", "Termin wählen"));
}
type Details = Parameters<typeof displayAppointment>[0] & { project?: string };
let appointment: Details;
function manage(info: Details) {
  appointment = info;
  start = info.start;
  type = info.type;
  callLanguage = info.callLanguage;
  project.value = info.project ?? "";
  history.replaceState(null, "", "#" + secret);
  render("manage", "");
  displayAppointment(info);
}
async function load() {
  if (!secret) return times();
  manage(await api("info", { secret }));
}
function confirmed(result: { secret: string; start: number }) {
  secret = result.secret;
  manage({ ...appointment, ...result });
}
setupPreparation(
  (turns, summarize = false) =>
    api("prepare", { secret, lang: de ? "de" : "en", turns, summarize }),
  async (notes) => {
    await api("share-notes", { secret, notes });
    appointment.notesShared = true;
    noteRecipient(appointment.hostName ?? "Michael Vogt", true);
  },
);
const feedback = el("feedback");
function showFeedback(message: string) {
  feedback.textContent = message;
  feedback.scrollIntoView({ block: "nearest" });
}
async function sendLink() {
  const fields = Object.fromEntries(new FormData(choose));
  const progress = verify.hidden ? el("status") : feedback;
  progress.textContent = t("Sending link…", "Link wird gesendet …");
  const captcha = await challenge(api, "code", progress);
  const response = await api("code", {
    captcha,
    ...fields,
    ...entry,
    quick,
    start,
    type,
    lang: de ? "de" : "en",
    confirmByLink: true,
    zone: formatter.resolvedOptions().timeZone,
  });
  markRequest(response.id);
  if (verify.hidden) rememberContact?.(fields);
  callLanguage = String(fields.callLanguage);
  feedback.textContent = "";
  el("recipient").textContent = t(
    "Open the email sent to " +
      fields.email +
      " and click “Confirm appointment” within 10 minutes. The time remains available to others until then.",
    "Öffnen Sie die E-Mail an " +
      fields.email +
      " und klicken Sie innerhalb von 10 Minuten auf „Termin bestätigen“. Bis dahin bleibt die Zeit für andere verfügbar.",
  );
  render("verify", t("Check your email", "E-Mails prüfen"), "", start);
  el("status").focus();
}
choose.onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    start = Number(new FormData(choose).get("start"));
    if (secret) return confirmed(await api("move", { secret, start }));
    await sendLink();
  });
};
el("resend").onclick = () => run(sendLink);
el("back").onclick = () =>
  render("choose", t("Choose a time", "Termin wählen"));
el("retry").onclick = () => {
  if (confirmation && !secret)
    location.replace(location.pathname + "?type=" + type);
  else run(load);
};
el("move").onclick = () => run(times);
el("cancel").onclick = () =>
  run(async () => {
    if (!confirm(t("Cancel this appointment?", "Diesen Termin absagen?")))
      return;
    await api("cancel", { secret });
    history.replaceState(null, "", location.pathname);
    secret = "";
    render("", t("Appointment cancelled", "Termin abgesagt"));
  });
if (confirmation) {
  const [, id, code] = confirmation;
  const redeem = async () => {
    render("", t("Confirming your appointment…", "Termin wird bestätigt …"));
    const result = await api("confirm", { id, code, confirmByLink: true });
    confirmed(result);
  };
  render(
    "finish",
    t("Confirm your appointment", "Termin bestätigen"),
    t(
      "Click below to book the time shown in your email.",
      "Mit einem Klick buchen Sie den Termin aus Ihrer E-Mail.",
    ),
  );
  language.hash = location.hash;
  el("finish").onclick = () => run(redeem);
  function whenVisible() {
    if (document.visibilityState !== "visible") return;
    document.removeEventListener("visibilitychange", whenVisible);
    if (requestedHere(id)) void run(redeem);
  }
  document.addEventListener("visibilitychange", whenVisible);
  whenVisible();
} else run(load);
export {};
