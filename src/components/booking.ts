import { challenge } from "./turnstile.js";
const de = document.documentElement.lang === "de";
const t = (en: string, german: string) => (de ? german : en);
const el = (id: string) => document.getElementById(id)!;
const choose = el("choose") as HTMLFormElement;
const verify = el("verify") as HTMLFormElement;
const select = choose.querySelector<HTMLSelectElement>('select[name="start"]')!;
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
const goalLabel = el("goal-label");
const defaultGoal = goalLabel.textContent;
function updateGoal() {
  const company = type === "company";
  if (project.value === "existing") {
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
let secret = location.hash.slice(1);
let requested = 0;
const fromConversation =
  !secret && new URLSearchParams(location.search).get("from") === "project";
if (fromConversation) {
  try {
    const transfer = JSON.parse(
      sessionStorage.getItem("project-booking") ?? "null",
    );
    if (transfer?.type === type) {
      requested = transfer.start;
      project.value = transfer.project;
      choose.querySelector("textarea")!.value = transfer.goal;
      goalLabel.textContent = t(
        "Review the text for your calendar invitation",
        "Text für Ihre Kalendereinladung prüfen",
      );
      sessionStorage.removeItem("project-booking");
    }
  } catch {
    /* Direct booking stays available without browser storage. */
  }
}
let id = "";
let start = 0;
let callLanguage = "";
let working = false;
function render(step: string, heading: string, status = "", when = 0) {
  for (const name of ["choose", "verify", "manage", "retry"])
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
  language.search = "?type=" + type;
  language.hash = secret;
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
    if (!verify.hidden && [403, 410, 429].includes(Number(status))) {
      showFeedback(
        status === 410
          ? expired
          : status === 429
            ? t(
                "Too many requests. Please try again later.",
                "Zu viele Anfragen. Bitte versuchen Sie es später erneut.",
              )
            : t(
                "That code doesn’t match. Enter the latest six-digit code.",
                "Der Code stimmt nicht. Geben Sie den neuesten sechsstelligen Code ein.",
              ),
      );
      if (status === 403) codeInput.select();
      return;
    }
    const message =
      status === 409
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
    el("confirm").textContent = t("Confirm booking", "Termin bestätigen");
    verify.removeAttribute("aria-busy");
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
  select.replaceChildren(
    new Option(t("Select a time", "Termin auswählen"), ""),
  );
  for (const time of slots)
    select.add(new Option(formatter.format(time), String(time)));
  el("timezone").textContent =
    t("Your local time", "Ihre Ortszeit") +
    " · " +
    formatter.resolvedOptions().timeZone;
  if (secret) {
    document.getElementById("fields")?.remove();
    el("submit").textContent = t("Confirm new time", "Neuen Termin bestätigen");
  }
  if (requested && slots.includes(requested)) select.value = String(requested);
  render(
    "choose",
    t("Choose a time", "Termin wählen"),
    requested && !select.value
      ? t(
          "That time was just taken. Choose another.",
          "Dieser Termin wurde inzwischen vergeben. Bitte wählen Sie einen anderen.",
        )
      : "",
  );
  requested = 0;
}
function manage(message: string) {
  history.replaceState(null, "", "#" + secret);
  render("manage", t("Your appointment", "Ihr Termin"), message, start);
}
async function load() {
  if (!secret) return times();
  const info = await api("info", { secret });
  start = info.start;
  type = info.type;
  callLanguage = info.callLanguage;
  project.value = info.project ?? "";
  manage("");
}
function confirmed(result: { secret: string; start: number }) {
  secret = result.secret;
  start = result.start;
  manage(
    t(
      "Confirmed. Your calendar invitation includes the Google Meet link and a link to reschedule or cancel.",
      "Ihr Termin ist bestätigt. In der Kalendereinladung finden Sie den Google-Meet-Link und einen Link zum Verschieben oder Absagen.",
    ),
  );
}
const codeInput = verify.querySelector("input")!;
const feedback = el("feedback");
const expired = t(
  "This code has expired or can no longer be used. Request a new code below.",
  "Dieser Code ist abgelaufen oder nicht mehr gültig. Fordern Sie unten einen neuen Code an.",
);
let expiryTimer: number | undefined;
function showFeedback(message: string) {
  feedback.textContent = message;
  feedback.scrollIntoView({ block: "nearest" });
}
async function sendCode() {
  const fields = Object.fromEntries(new FormData(choose));
  if (!verify.hidden)
    showFeedback(t("Sending a new code…", "Neuer Code wird gesendet …"));
  else
    el("status").textContent = t("Sending your code…", "Code wird gesendet …");
  const captcha = await challenge(
    api,
    "code",
    verify.hidden ? el("status") : feedback,
  );
  const response = await api("code", {
    captcha,
    ...fields,
    fromConversation,
    start,
    type,
    lang: de ? "de" : "en",
  });
  id = response.id;
  callLanguage = String(fields.callLanguage);
  verify.reset();
  feedback.textContent = "";
  el("recipient").textContent = t(
    "Enter the code sent to " + fields.email + ". It expires in 10 minutes.",
    "Geben Sie den Code aus der E-Mail an " +
      fields.email +
      " ein. Er gilt 10 Minuten.",
  );
  render("verify", t("Check your email", "E-Mails prüfen"), "", start);
  codeInput.focus();
  window.clearTimeout(expiryTimer);
  expiryTimer = window.setTimeout(() => {
    if (!verify.hidden && !working) showFeedback(expired);
  }, 600000);
}
choose.onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    start = Number(select.value);
    if (secret) return confirmed(await api("move", { secret, start }));
    await sendCode();
  });
};
verify.onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    const code = codeInput.value.replace(/\s/g, "");
    if (!/^[0-9]{6}$/.test(code)) {
      showFeedback(
        t(
          "Enter all six digits from the email.",
          "Geben Sie alle sechs Ziffern aus der E-Mail ein.",
        ),
      );
      codeInput.focus();
      return;
    }
    const progress = t("Confirming your booking…", "Termin wird bestätigt …");
    el("confirm").textContent = progress;
    verify.setAttribute("aria-busy", "true");
    showFeedback(
      t(
        "Checking availability and creating your invitation…",
        "Verfügbarkeit wird geprüft und die Einladung erstellt …",
      ),
    );
    const result = await api("confirm", { id, code });
    window.clearTimeout(expiryTimer);
    confirmed(result);
    el("status").focus();
  });
};
el("resend").onclick = () => run(sendCode);
el("back").onclick = () => {
  window.clearTimeout(expiryTimer);
  if (requested && slots.includes(requested)) select.value = String(requested);
  render(
    "choose",
    t("Choose a time", "Termin wählen"),
    requested && !select.value
      ? t(
          "That time was just taken. Choose another.",
          "Dieser Termin wurde inzwischen vergeben. Bitte wählen Sie einen anderen.",
        )
      : "",
  );
  requested = 0;
};
el("retry").onclick = () => run(load);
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
run(load);
export {};
