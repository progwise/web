"use strict";
const el = (id) => document.getElementById(id);
const number = new Intl.NumberFormat("de-DE");
const percent = new Intl.NumberFormat("de-DE", {
  style: "percent",
  maximumFractionDigits: 1,
});
const values = (row) => [
  number.format(row.clicks),
  number.format(row.opens),
  number.format(row.confirmed),
  row.rate === null ? "–" : percent.format(row.rate),
];
function add(parent, tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}
function render(data) {
  el("period").textContent = data.period;
  el("summary").replaceChildren();
  const totals = [number.format(data.views), ...values(data)];
  [
    "Seitenaufrufe",
    "Buttonklicks",
    "Formularaufrufe",
    "Bestätigte Termine",
    "Buchungsquote",
  ].forEach((label, i) =>
    add(add(el("summary"), "div", label), "strong", totals[i]),
  );
  el("other").textContent =
    data.otherConfirmed || data.otherOpens
      ? "Zusätzlich ohne zugeordneten Button und außerhalb der Quote · " +
        data.otherOpens +
        " Aufrufe, " +
        data.otherConfirmed +
        " Bestätigungen"
      : "";
  el("results").replaceChildren();
  for (const group of data.groups) {
    const table = add(el("results"), "table", "");
    table.setAttribute("aria-label", group.page);
    const caption = table.createCaption();
    add(caption, "strong", group.page);
    add(
      caption,
      "span",
      number.format(group.views) +
        " Seitenaufrufe · " +
        number.format(group.clicks) +
        " Klicks · Klickrate " +
        (group.clickRate === null ? "–" : percent.format(group.clickRate)),
    );
    const head = table.createTHead().insertRow();
    for (const text of [
      "Button",
      "Klicks",
      "Formulare",
      "Bestätigt",
      "Buchungsquote",
    ])
      add(head, "th", text).scope = "col";
    const body = table.createTBody();
    for (const row of group.rows) {
      const tr = body.insertRow();
      const label = add(tr, "th", row.button);
      label.scope = "row";
      add(label, "small", row.position);
      for (const value of values(row)) add(tr, "td", value);
    }
    const foot = table.createTFoot().insertRow();
    add(foot, "th", "Gesamt").scope = "row";
    for (const value of values(group)) add(foot, "td", value);
  }
}
function clearReport() {
  el("dashboard").hidden = true;
  for (const id of ["period", "summary", "other", "results"])
    el(id).replaceChildren();
}
async function run(action) {
  const login = action === "login";
  const controls = document.querySelectorAll("main button, main select");
  controls.forEach((node) => (node.disabled = true));
  el("status").textContent = "Bitte warten …";
  if (action === "logout") clearReport();
  try {
    const body = { days: Number(el("days").value) };
    if (login) {
      body.username = el("user").value;
      body.password = el("password").value;
      el("password").value = "";
    }
    const res = await fetch("/api/sales/" + action, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(16000),
    });
    el("status").textContent = "";
    if (res.status === 401 || (res.ok && action === "logout")) {
      clearReport();
      el("login").hidden = false;
      if (login)
        el("status").textContent =
          "Anmeldung fehlgeschlagen. Bitte prüfe Deine Zugangsdaten.";
      return;
    }
    if (!res.ok) throw res.status;
    render(await res.json());
    el("login").hidden = true;
    el("dashboard").hidden = false;
  } catch (error) {
    if (action === "logout") {
      el("dashboard").hidden = false;
      el("status").textContent =
        "Abmeldung fehlgeschlagen. Bitte erneut abmelden.";
    } else {
      clearReport();
      el("login").hidden = false;
      el("status").textContent =
        error === 429
          ? "Zu viele Versuche. Bitte in zehn Minuten erneut anmelden."
          : "Daten derzeit nicht verfügbar. Bitte Seite neu laden.";
    }
  } finally {
    controls.forEach((node) => (node.disabled = false));
  }
}
el("login").onsubmit = (e) => {
  e.preventDefault();
  run("login");
};
el("days").onchange = el("refresh").onclick = () => run("report");
el("logout").onclick = () => run("logout");
window.addEventListener("pagehide", clearReport);
window.addEventListener("pageshow", () => run("report"));
