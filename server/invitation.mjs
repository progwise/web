const agendas = {
  company: {
    en: [
      "Think of one change you’d like to make to your software. An example in your own words is enough.",
      "• What would change in your team’s day-to-day work?",
      "• Who can access the code, data and hosting accounts today?",
      "• Which changes would you like your team to make independently?",
      "We’ll identify one practical step towards giving your team more control.",
    ],
    de: [
      "Denken Sie an eine Änderung, die Sie sich für Ihre Software wünschen. Ein Beispiel in Ihren eigenen Worten genügt.",
      "• Was würde sich im Arbeitsalltag Ihres Teams ändern?",
      "• Wer hat heute Zugriff auf Code, Daten und Hosting-Konten?",
      "• Welche Änderungen soll Ihr Team selbst umsetzen können?",
      "Gemeinsam bestimmen wir einen ersten Schritt, der Ihrem Team mehr Kontrolle gibt.",
    ],
  },
  developer: {
    en: [
      "Pick one recent change from a client project. You can describe it without sharing code or naming the client.",
      "• How did you and the client agree on what the change should do?",
      "• How do you test AI-assisted changes, and who reviews them independently?",
      "• Who accepts the result, and who decides when it goes live?",
      "We’ll look at what to document in the client’s repository so another developer can pick up the work.",
    ],
    de: [
      "Wählen Sie eine Änderung aus einem aktuellen Kundenprojekt. Sie brauchen weder Code zu zeigen noch den Kunden zu nennen.",
      "• Wie haben Sie mit dem Kunden geklärt, was die Änderung leisten soll?",
      "• Wie testen Sie mit KI erstellte Änderungen und wer prüft sie unabhängig?",
      "• Wer nimmt das Ergebnis ab und wer entscheidet über die Veröffentlichung?",
      "Wir besprechen, was ins Repository des Kunden gehört, damit andere Entwickler die Arbeit fortsetzen können.",
    ],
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
  const de = data.lang === "de";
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
    ...agendas[data.type][data.lang],
    "",
    de ? "Ihr Anliegen" : "What you’d like to discuss",
    escapeHtml(data.goal),
    [data.name, data.company, data.website].map(escapeHtml).join(" · "),
  ].join("\n");
}
