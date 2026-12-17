import { describeInfo } from "./project-info.mjs";
const agendas = {
  company: {
    existing: {
      en: [
        "Taking over existing software",
        "Think of a change your team has been waiting for.",
        "• Who has access to the code, data and hosting accounts?",
        "• Which business processes must keep running during a handover?",
        "• What would you like your team to change independently?",
        "We’ll use your example to identify what to document and test before making the first change.",
      ],
      de: [
        "Bestehende Software übernehmen",
        "Denken Sie an eine Änderung, auf die Ihr Team schon länger wartet.",
        "• Wer hat Zugriff auf Code, Daten und Hosting-Konten?",
        "• Welche Abläufe müssen bei einer Übernahme ohne Unterbrechung weiterlaufen?",
        "• Was möchten Sie künftig selbst ändern können?",
        "An Ihrem Beispiel klären wir, was wir vor der ersten Änderung dokumentieren und testen sollten.",
      ],
    },
    new: {
      en: [
        "Starting a new software project",
        "Pick one task your team does today that the software should make easier.",
        "• Who does the work, and where do they lose time?",
        "• What must the first version do for your team to use it?",
        "• Who should control access, approve changes and decide when to release them?",
        "We’ll outline a first version your team can test and how to keep the code, data and accounts under your control from day one.",
      ],
      de: [
        "Ein neues Softwareprojekt starten",
        "Denken Sie an eine Aufgabe, die die Software Ihrem Team erleichtern soll.",
        "• Wer erledigt diese Aufgabe heute und wo geht Zeit verloren?",
        "• Was muss die erste Version können, damit Ihr Team sie einsetzen kann?",
        "• Wer soll Zugänge verwalten, Änderungen abnehmen und über die Veröffentlichung entscheiden?",
        "Wir skizzieren eine erste Version, die Ihr Team testen kann, und klären, wie Sie von Anfang an die Kontrolle über Code, Daten und Konten behalten.",
      ],
    },
  },
  developer: {
    existing: {
      en: [
        "Introducing the process in an existing client project",
        "Pick a recent change. You can describe it without sharing code or naming the client.",
        "• Can a new developer build, test and deploy the current version from the client’s repository?",
        "• Which critical behaviour is still undocumented or untested?",
        "• Who reviews AI-assisted changes, accepts the result and authorizes deployment?",
        "We’ll choose one change to take through the process while keeping the current release path working.",
      ],
      de: [
        "Den Prozess in einem bestehenden Kundenprojekt einführen",
        "Wählen Sie eine aktuelle Änderung. Sie brauchen weder Code zu zeigen noch den Kunden zu nennen.",
        "• Kann ein neuer Entwickler die aktuelle Version aus dem Repository des Kunden bauen, testen und bereitstellen?",
        "• Welches wichtige Verhalten ist noch nicht dokumentiert oder durch Tests abgesichert?",
        "• Wer prüft KI-gestützte Änderungen, nimmt das Ergebnis ab und gibt die Bereitstellung frei?",
        "Wir wählen eine Änderung aus, an der Sie den Prozess erproben können, ohne die laufende Auslieferung zu unterbrechen.",
      ],
    },
    new: {
      en: [
        "Setting up a new client project",
        "Bring one requirement from a project you’re planning. A short description is enough.",
        "• How will you and the client turn that requirement into a testable acceptance criterion?",
        "• Which architecture decisions, tests and AI instructions belong in the client’s repository from the start?",
        "• Who reviews the first change, who accepts it and who decides when it goes live?",
        "We’ll map the first requirement through to release so the client can take part from day one.",
      ],
      de: [
        "Ein neues Kundenprojekt aufsetzen",
        "Denken Sie an eine Anforderung aus einem geplanten Projekt. Eine kurze Beschreibung genügt.",
        "• Wie formulieren Sie mit dem Kunden daraus ein prüfbares Abnahmekriterium?",
        "• Welche Architekturentscheidungen, Tests und KI-Anweisungen gehören von Anfang an ins Repository des Kunden?",
        "• Wer prüft die erste Änderung, wer nimmt sie ab und wer entscheidet über die Veröffentlichung?",
        "Wir gehen den Weg von der ersten Anforderung bis zur Veröffentlichung durch und klären, wie der Kunde von Anfang an mitwirken kann.",
      ],
    },
  },
};

export function managementLink(origin, lang, secret) {
  return origin + (lang === "de" ? "/de/book/" : "/book/") + "#" + secret;
}

function escapeHtml(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function invitation(data, language, link) {
  const lang = data.callLanguage ?? data.lang;
  const de = lang === "de";
  // Earlier bookings have no project context. Don't assume a takeover.
  const agenda =
    data.project === "migration"
      ? [
          de
            ? "Migration auf einen neuen Technologie-Stack"
            : "Migration to a new technology stack",
        ]
      : data.project && !data.fromConversation
        ? agendas[data.type][data.project][lang]
        : [];
  const action = de
    ? "Termin verschieben oder absagen"
    : "Reschedule or cancel";
  return [
    language + (de ? " · 20 Minuten" : " · 20 minutes"),
    '<a href="' + escapeHtml(link) + '">' + action + "</a>",
    de
      ? "Bitte behalten Sie diesen persönlichen Link für sich."
      : "Please keep this personal link private.",
    "",
    ...agenda,
    "",
    de ? "Ihr Anliegen" : "What you’d like to discuss",
    escapeHtml(data.goal),
    ...(data.info ? [escapeHtml(describeInfo(data.info, lang))] : []),
    [data.name, data.company, data.website].map(escapeHtml).join(" · "),
  ].join("\n");
}
