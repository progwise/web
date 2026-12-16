const de = document.documentElement.lang === "de";
const t = (en: string, german: string) => (de ? german : en);
const el = (id: string) => document.getElementById(id)!;
const choose = el("choose") as HTMLFormElement;
const verify = el("verify") as HTMLFormElement;
const select = choose.querySelector("select")!;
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
let secret = location.hash.slice(1);
let id = "";
let start = 0;
let working = false;
function render(step: string, heading: string, status = "", when = 0) {
  for (const name of ["choose", "verify", "manage", "retry"])
    el(name).hidden = name !== step;
  el("step").textContent = heading;
  el("status").textContent = status;
  el("selection").textContent = when
    ? formatter.format(when) + " · " + formatter.resolvedOptions().timeZone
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
    const message =
      status === 409
        ? t(
            "That time has just become unavailable. Please choose another.",
            "Dieser Termin ist inzwischen belegt. Bitte wählen Sie einen anderen.",
          )
        : status === 403
          ? t(
              "Check your code or go back to request a new one.",
              "Prüfen Sie Ihren Code oder fordern Sie über „Angaben ändern“ einen neuen an.",
            )
          : status === 429
            ? t(
                "Too many requests. Try again in 15 minutes.",
                "Zu viele Anfragen. Bitte versuchen Sie es in 15 Minuten erneut.",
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
  const { slots } = await api("slots");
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
    el("fields").remove();
    el("submit").textContent = t("Confirm new time", "Neuen Termin bestätigen");
  }
  render("choose", t("Choose a time", "Termin wählen"));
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
  manage("");
}
function confirmed(result: { secret: string; start: number }) {
  secret = result.secret;
  start = result.start;
  manage(
    t(
      "Confirmed. Look for your Google Meet invitation by email.",
      "Ihr Termin ist bestätigt. Die Einladung mit Google-Meet-Link kommt per E-Mail.",
    ),
  );
}
choose.onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    start = Number(select.value);
    if (secret) return confirmed(await api("move", { secret, start }));
    const fields = Object.fromEntries(new FormData(choose));
    id = (await api("code", { ...fields, start, type, lang: de ? "de" : "en" }))
      .id;
    verify.reset();
    render(
      "verify",
      t("Check your email", "E-Mails prüfen"),
      t("Enter the code sent to ", "Geben Sie den Code aus der E-Mail ein. ") +
        fields.email,
      start,
    );
    verify.querySelector("input")!.focus();
  });
};
verify.onsubmit = (e) => {
  e.preventDefault();
  run(async () =>
    confirmed(
      await api("confirm", { id, code: new FormData(verify).get("code") }),
    ),
  );
};
el("back").onclick = () =>
  render("choose", t("Choose a time", "Termin wählen"));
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
