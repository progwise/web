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
    if (!request?.only) project.push(turn);
  }
  return { informal, project };
}

// The homepage selection is useful even without a business domain.
export function serviceOpening(type, lang, informal = false) {
  const de = lang === "de";
  if (type === "developer")
    return {
      question: !de
        ? "Which step in your client projects would you like to improve first?"
        : informal
          ? "Welchen Schritt in deinen Kundenprojekten möchtest du zuerst verbessern?"
          : "Welchen Schritt in Ihren Kundenprojekten möchten Sie zuerst verbessern?",
      choices: de
        ? [
            "Anforderungen klären",
            "KI für die Umsetzung einsetzen",
            "Änderungen prüfen und freigeben",
            "Ein Kundenprojekt übernehmen",
          ]
        : [
            "Clarify requirements",
            "Use AI to implement changes",
            "Review and approve changes",
            "Take over a client project",
          ],
    };
  return {
    question: !de
      ? "Are you planning new software or would you like to make your own changes to an existing system?"
      : informal
        ? "Planst du neue Software oder möchtest du bestehende Software selbst ändern können?"
        : "Planen Sie neue Software oder möchten Sie bestehende Software selbst ändern können?",
    choices: de
      ? [
          "Neue Software planen",
          "Bestehende Software selbst ändern",
          "Den Anbieter wechseln",
        ]
      : [
          "Plan new software",
          "Change existing software ourselves",
          "Switch suppliers",
        ],
  };
}
export function acknowledge(informal, hasContext, type) {
  const start = serviceOpening(type, "de", informal);
  const greeting = informal ? "Klar, gerne!" : "Sehr gerne.";
  return {
    question: hasContext ? greeting : greeting + " " + start.question,
    choices: hasContext
      ? [
          informal ? "Was empfiehlst du?" : "Was empfehlen Sie?",
          "Ich möchte noch etwas ergänzen",
        ]
      : start.choices,
    ready: false,
    propose: false,
  };
}
