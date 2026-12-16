import test from "node:test";
import assert from "node:assert/strict";
import { addressRequest, chatContext } from "../server/address.mjs";
import { advisor } from "../server/advisor.mjs";
const turn = (answer) => ({
  key: "chat",
  question: "Was können wir für Sie tun?",
  answer,
  choice: -1,
});
test("A request for du is acknowledged immediately, without a sales prompt or model call", async () => {
  const ask = advisor("example", () =>
    assert.fail("should not call the model"),
  );
  const result = await ask({
    lang: "de",
    turns: [turn("Bitte sag Du zu mir.")],
  });
  assert.equal(result.question, "Klar, gerne! Was hast du vor?");
  assert.equal(result.ready, false);
  assert.equal(result.propose, false);
  assert.ok(result.choices.length >= 2);
});
test("The last explicit preference wins, even after saving a long conversation", () => {
  for (const text of [
    "Bitte sag Du zu mir.",
    "Du kannst mich ruhig duzen.",
    "Können wir uns duzen?",
    "Bitte duze mich!",
    "Gerne per Du",
    "Bitte nicht siezen.",
  ]) {
    assert.deepEqual(
      addressRequest(text),
      { informal: true, only: true },
      text,
    );
  }
  const history = [
    turn("Ich brauche eine App."),
    turn("Bitte sag Du zu mir."),
    ...Array(15).fill(turn("Sie soll einfach sein.")),
  ];
  const saved = JSON.parse(JSON.stringify(history));
  const { informal, project } = chatContext(saved, "de");
  assert.ok(informal);
  assert.equal(project.length, 16);
  for (const text of [
    "Bitte wieder Sie.",
    "Bitte siezen Sie mich.",
    "Bitte nicht duzen.",
  ]) {
    const next = chatContext([...saved, turn(text)], "de");
    assert.equal(next.informal, false, text);
    assert.equal(next.project.length, 16);
  }
  assert.equal(chatContext(saved, "en").informal, false);
  assert.equal(addressRequest("Wie können wir unsere Kunden duzen?"), null);
  assert.deepEqual(
    addressRequest("Bitte sag du zu mir. Ich brauche eine App."),
    { informal: true, only: false },
  );
});
test("The next AI turn uses the chosen register outside the transcript window", async () => {
  let instructions;
  const ask = advisor("example", async (url, options) => {
    instructions = JSON.parse(options.body).instructions;
    const reply = {
      insight: "Ein Prototyp hilft.",
      followUp: "Was hast du vor?",
      mode: "discover",
      focus: "unclear",
      choices: ["A", "B"],
      suggestion: "s",
      brief: "b",
      ready: false,
      propose: false,
    };
    return Response.json({
      output: [
        { content: [{ type: "output_text", text: JSON.stringify(reply) }] },
      ],
    });
  });
  await ask({ lang: "de", informal: true, turns: [turn("Eine App")] });
  assert.match(instructions, /consistently in informal German/);
});
