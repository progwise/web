import { bookingCopy, bookingIntro } from "./booking-copy.mjs";
import { summarySections } from "./summary-sections.mjs";
import {
  describeSource,
  describeCheck,
  isWebsiteCheck,
} from "./booking-context.mjs";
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

function emailLink(data, phase) {
  const { email } = data;
  if (!email) return "";
  const lang = data.callLanguage ?? data.lang;
  const de = lang === "de";
  const topic =
    bookingCopy(data, lang)?.title ??
    (de ? "Ihr Gespräch mit Progwise" : "Your call with Progwise");
  const subject =
    phase === "before"
      ? de
        ? "Vorbereitung auf unser Gespräch"
        : "Preparing for our call"
      : de
        ? "Nächste Schritte"
        : "Next steps";
  const recipient = encodeURIComponent(email).replace("%40", "@");
  return `<a href="mailto:${recipient}?subject=${encodeURIComponent(topic + " – " + subject)}">${escapeHtml(email)}</a>`;
}

function websiteLink(website) {
  if (!website || !URL.canParse(website)) return "";
  const url = new URL(website);
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    return "";
  const href = escapeHtml(url.href);
  return ` <a href="${href}" target="_blank" rel="noopener noreferrer">${href}</a>`;
}

function personalOpening(goal, de) {
  // Only paraphrase a single simple question without references that would
  // have to change perspective. Keep the original in the private events.
  const match = (
    de ? /^Wie können wir (.+)\?$/i : /^How can (?:we|I) (.+)\?$/i
  ).exec(goal);
  const subject = match?.[1];
  if (
    subject &&
    subject.length <= 160 &&
    !/[.,?!:;<>]/.test(subject) &&
    !/\b(wir|ich|uns|mich|mir|mein\w*|unser\w*|sie|ihnen|ihr\w*|we|i|our|ours|me|my|us|you|your)\b/i.test(
      subject,
    )
  ) {
    return de
      ? "vielen Dank für Ihre Nachricht. Ich möchte mit Ihnen herausfinden, wie Sie " +
          escapeHtml(subject) +
          " können."
      : "Thank you for getting in touch. I’d like to explore with you how you can " +
          escapeHtml(subject) +
          ".";
  }
  const text = "<i>" + escapeHtml(goal) + "</i>";
  if (goal.endsWith("?"))
    return de
      ? "vielen Dank für Ihre Nachricht. Ihre Frage " +
          text +
          " würde ich gern gleich zu Beginn mit Ihnen besprechen."
      : "Thank you for getting in touch. I’d like to start with your question, " +
          text;
  return de
    ? "vielen Dank für Ihre Nachricht. Für unser Gespräch habe ich mir Ihr Anliegen notiert.\n" +
        text
    : "Thank you for getting in touch. I’ve made a note of what you’d like to discuss.\n" +
        text;
}

export function invitation(data, language, link) {
  const lang = data.callLanguage ?? data.lang;
  const de = lang === "de";
  const t = (en, german) => (de ? german : en);
  const page = data.source?.split("-")[0];
  const goal = data.goal?.trim();
  const topic =
    (!goal && bookingIntro(data.source, lang)) ||
    {
      choice: t(
        "We’ll use your example to see what your team can do with the AI tools you already have and when custom software would be worth the investment.",
        "An Ihrem Beispiel schauen wir gemeinsam, wie weit Ihr Team mit den vorhandenen KI-Tools kommt und wann sich eigene Software lohnen würde.",
      ),
      wp: t(
        "Think of the last change that took too long on your website. We’ll use it to explore whether moving off WordPress would make your team’s work easier.",
        "Denken Sie an die letzte Änderung Ihrer Website, die zu viel Zeit gekostet hat. An diesem Beispiel besprechen wir, ob sich ein Wechsel von WordPress für Sie lohnt.",
      ),
      pforte: t(
        "Which change has your team been waiting for? We’ll explore how your team could make that change with AI and how to check it before release.",
        "Auf welche Änderung wartet Ihr Team gerade? Wir besprechen, wie es diese mit KI selbst umsetzen und vor der Veröffentlichung prüfen könnte.",
      ),
    }[page];
  const agenda = topic
    ? [topic]
    : data.project === "migration"
      ? [
          t(
            "Migration to a new technology stack",
            "Migration auf einen neuen Technologie-Stack",
          ),
        ]
      : data.project && !data.fromConversation
        ? agendas[data.type][data.project][lang]
        : goal
          ? [
              t(
                "Let’s walk through an example from your day-to-day work and decide what to try first.",
                "Am besten gehen wir gemeinsam ein Beispiel aus Ihrem Alltag durch und überlegen, was Sie als Erstes ausprobieren können.",
              ),
            ]
          : [
              t(
                "We’ll use your example to agree on a practical next step.",
                "Wir besprechen anhand Ihres Beispiels, welcher nächste Schritt für Sie sinnvoll ist.",
              ),
            ];
  const site = isWebsiteCheck(data.source) ? websiteLink(data.website) : "";
  const action = t("Reschedule or cancel", "Termin verschieben oder absagen");
  return [
    language + (de ? " · 20 Minuten" : " · 20 minutes"),
    t("Hello ", "Hallo ") + escapeHtml(data.name) + ",",
    goal && !data.invitationIntro
      ? personalOpening(goal, de)
      : t(
          "Thank you for your message and for making time to talk.",
          "vielen Dank für Ihre Nachricht. Schön, dass Sie sich Zeit für ein Gespräch nehmen!",
        ),
    isWebsiteCheck(data.source) &&
      t(
        `I’ll review your website${site} before our call.`,
        `Ich schaue mir Ihre Website${site} vor unserem Gespräch an.`,
      ),
    data.invitationIntro ? escapeHtml(data.invitationIntro) : agenda.join("\n"),
    t(
      "I look forward to speaking with you on Google Meet.",
      "Ich freue mich auf unser Gespräch per Google Meet.",
    ) +
      "\n" +
      escapeHtml(data.hostName?.trim() || "Michael Vogt") +
      " · Progwise",
    t(
      "If your plans change, please use this private link and keep it to yourself.",
      "Falls Ihnen etwas dazwischenkommt, können Sie den Termin hier ändern. Bitte behalten Sie den Link für sich.",
    ) +
      '\n<a href="' +
      escapeHtml(link) +
      '">' +
      action +
      "</a>",
  ]
    .filter(Boolean)
    .join("\n\n");
}

const headings = new Set(Object.values(summarySections).flat());

export function sharedNotes(notes, boldHeadings = true) {
  return notes
    ? "<b>Geteilte Gesprächsnotizen</b>\n\n" +
        notes
          .split("\n")
          .map((line) => {
            const escaped = escapeHtml(line);
            return boldHeadings && headings.has(line.trim())
              ? "<b>" + escaped + "</b>"
              : escaped;
          })
          .join("\n")
    : "";
}

// Only the two private host events get attribution and internal notes.
export function preparation(data) {
  return privateDetails(data, "before");
}

function privateDetails(data, phase) {
  const project = {
    new: "Neues Projekt",
    existing: "Bestehende Software",
    migration: "Migration",
  };
  const section = (heading, ...lines) => {
    const content = lines.filter(Boolean).map(escapeHtml).join("\n");
    return content ? "<b>" + heading + "</b>\n" + content : "";
  };
  return [
    [
      section(
        "Kontakt",
        [data.name, data.position].filter(Boolean).join(" · "),
        data.company,
      ),
      emailLink(data, phase),
      websiteLink(data.website).trimStart(),
    ]
      .filter(Boolean)
      .join("\n"),
    section(
      "Anlass",
      describeSource(data),
      [
        data.type === "developer" ? "Entwickler / Agentur" : "Unternehmen",
        project[data.project],
        (data.callLanguage ?? data.lang) === "de" ? "Deutsch" : "Englisch",
      ]
        .filter(Boolean)
        .join(" · "),
      data.internalMatch && "Interne Empfehlung · " + data.internalMatch,
    ),
    section("Ergebnis des Selbstchecks", describeCheck(data)),
    section("Gesprächsziel", data.goal),
    sharedNotes(data.sharedNotes),
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function followUp(data) {
  return [
    "<b>Checkliste</b>",
    "• Ergebnis und offene Fragen festhalten",
    "• Nächste Schritte mit Zuständigkeiten und Fristen notieren",
    "• Zusammenfassung und zugesagte Unterlagen senden",
    "• Bei Bedarf Wiedervorlage eintragen",
    "",
    privateDetails(data, "after"),
  ].join("\n");
}
