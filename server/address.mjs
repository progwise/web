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

export function acknowledge(informal, hasContext) {
  return {
    question: informal
      ? hasContext
        ? "Klar, gerne! Wie möchtest du weitermachen?"
        : "Klar, gerne! Was hast du vor?"
      : hasContext
        ? "Sehr gerne. Wie möchten Sie weitermachen?"
        : "Sehr gerne. Was haben Sie vor?",
    choices: hasContext
      ? [
          informal ? "Was empfiehlst du?" : "Was empfehlen Sie?",
          "Ich möchte noch etwas ergänzen",
        ]
      : [
          "Ich plane etwas Neues",
          "Ich möchte unabhängiger werden",
          "Ich habe eine Frage",
        ],
    ready: false,
    propose: false,
  };
}
