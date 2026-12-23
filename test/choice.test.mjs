import test from "node:test";
import assert from "node:assert/strict";
import { assess, examples } from "../server/choice.mjs";

test("the examples explain different business needs", () => {
  assert.equal(assess(examples.shop).outcome, "tool");
  assert.ok(assess(examples.agency).reasons.includes("service"));
  assert.deepEqual(assess(examples.partners).reasons, [
    "access",
    "guided",
    "impact",
  ]);
});

test("instruction reviews alone require no custom app", () => {
  assert.deepEqual(examples.shopReview, [
    ...examples.shop.slice(0, 4),
    "audit",
  ]);
  assert.deepEqual(assess(examples.shopReview), {
    outcome: "repo",
    reasons: ["audit"],
  });
});

test("personally managed services and scheduled reports can stay in the tool", () => {
  assert.equal(assess(["managed", ...examples.shop.slice(1)]).outcome, "tool");
  assert.deepEqual(assess(["internal", "report", ...examples.shop.slice(2)]), {
    outcome: "tool",
    reasons: ["report"],
  });
});

test("each application requirement takes precedence over instruction reviews", () => {
  for (const [index, value] of [
    "serve",
    "guided",
    "restricted",
    "serious",
  ].entries()) {
    for (const controls of ["audit", "document"]) {
      const answers = [...examples.shop.slice(0, 4), controls];
      answers[index] = value;
      assert.equal(assess(answers).outcome, "build");
    }
  }
});

import { bookingContext, describeContext } from "../server/booking-context.mjs";
test("booking distinguishes examples and partial answers, and discards unknown labels", () => {
  assert.deepEqual(bookingContext("custom", "own.internal"), {});
  assert.deepEqual(bookingContext("choice-top", "own.internal.<b>"), {
    source: "choice-top",
  });
  const demo = describeContext({
    source: "choice-result",
    check: ["shopReview", ...examples.shopReview].join("."),
  });
  assert.match(demo, /Beispiel.*Webshop mit Reviews/);
  assert.match(demo, /KI-Tool mit Repository/);
  const partial = describeContext({
    source: "choice-footer",
    check: "own.managed",
  });
  assert.match(partial, /Persönliche Kundenbetreuung/);
  assert.doesNotMatch(partial, /Empfehlung/);
});
