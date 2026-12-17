// Rebuild register from visitor messages, including saved turns outside the AI window.
export function addressRequest(text) {
  const clean = text
    .toLowerCase()
    .replace(/[„“”"'!?.:,;–—-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const phraseStart = clean
    .replace(
      /^(?:du (?:kannst|darfst)|sie (?:können|dürfen)|kannst du|können sie|können wir|wollen wir|wir können|lass uns|bleiben wir|wir bleiben)\b\s*/,
      "",
    )
    .replace(
      /^(?:(?:ja|gern|gerne|bitte|doch|lieber|wieder|einfach|ruhig|ab jetzt|uns|mich|beim|per|zum) )+/,
      "",
    );
  const forms = [
    /^(?:nicht (?:mehr )?)?(?:duzen|siezen)(?: sie (?:mich|uns))?\b/,
    /^(?:duze?|sieze?) (?:mich|uns)\b/,
    /^sag(?:e|en sie)? (?:doch |bitte |einfach |lieber |wieder )*(?:du|sie) zu mir\b/,
    /^(?:du|sie)(?= bitte$| bleiben$|$)/,
  ];
  const match = forms
    .map((pattern) => phraseStart.match(pattern))
    .find(Boolean);
  if (!match) return null;
  const phrase = match[0];
  const informal = /\bdu(?:z(?:e|en)?)?\b/.test(phrase);
  return {
    informal: informal !== /\bnicht\b/.test(phrase),
    only: /^(?: (?:bitte|gern|gerne|bleiben|danke))*$/.test(
      phraseStart.slice(phrase.length),
    ),
  };
}
export function chatContext(turns, lang) {
  let informal = false;
  const project = [];
  for (const turn of turns) {
    const request = lang === "de" ? addressRequest(turn.answer) : null;
    if (request) informal = request.informal;
    if (!request?.only && turn.key !== "continue") project.push(turn);
  }
  return { informal, project };
}

// The homepage selection is useful even without a business domain.
export function serviceOpening(type, lang, informal = false) {
  const de = lang === "de";
  const client = type === "developer";
  return {
    question: client
      ? de
        ? "Wo steht das Kundenprojekt gerade?"
        : "What stage is the client project at?"
      : !de
        ? "Are you planning new software, working on an existing system or moving to a different technology stack?"
        : informal
          ? "Planst du neue Software, entwickelst du bestehende Software weiter oder möchtest du die Technologie wechseln?"
          : "Planen Sie neue Software, entwickeln Sie bestehende Software weiter oder möchten Sie die Technologie wechseln?",
    choices: de
      ? [
          client ? "Neues Kundenprojekt" : "In Planung",
          "In Entwicklung",
          "Bereits im Einsatz",
          "Bestehende Software auf einen neuen Stack migrieren",
        ]
      : [
          client ? "New client project" : "Still planning",
          "In development",
          "Already in use",
          "Migrate existing software to a new stack",
        ],
  };
}
export function acknowledge(informal, hasContext, type) {
  const start = serviceOpening(type, "de", informal);
  const greeting = informal ? "Klar, gerne!" : "Sehr gerne.";
  return {
    question: hasContext ? greeting : greeting + " " + start.question,
    choices: hasContext
      ? ["Zurück zum Projekt", "Ich möchte noch etwas ergänzen"]
      : start.choices,
    ready: false,
    propose: false,
  };
}
