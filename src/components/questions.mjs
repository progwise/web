// A clear request should open a reviewable choice even when the model is unavailable.
// This helper never submits a request.
export function asksForProposal(text) {
  if (/\b(no|not|never|don't|don’t|kein\w*|nicht|ohne)\b/i.test(text))
    return false;
  return (
    /\b(want|need|request|like|send|provide|prepare|get|receive|looking for)\b.{0,70}\b(proposal|quote|quotation)\b/i.test(
      text,
    ) ||
    /\b(möchte\w*|wollen|brauche\w*|benötige\w*|bitte|senden|schicken|erstellen|hätte\w*)\b.{0,70}\bangebot\b/i.test(
      text,
    ) ||
    /^(?:a |ein )?(?:written |schriftliches )?(?:angebot|quote|proposal)[.!? ]*$/i.test(
      text,
    )
  );
}
