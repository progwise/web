import test from "node:test";
import assert from "node:assert/strict";
import { bookings } from "../server/bookings.mjs";
import { advisor } from "../server/advisor.mjs";
import { day } from "../server/calendar.mjs";
import { flow, asksForProposal } from "../src/components/questions.mjs";
const proposal = {
  lang: "de",
  type: "developer",
  kind: "proposal",
  email: "test@example.org",
  phone: "+49 123 456789",
  name: "Guest",
  company: "Company",
  callback: "Mornings",
  zone: "Europe/Berlin",
  brief: "Migrate the customer portal.",
};
const saved = {
  kind: "save",
  lang: "en",
  type: "company",
  email: proposal.email,
  turns: [{ key: "why", question: "Why?", answer: "Control", choice: 0 }],
  reminder: true,
};
function setup(t) {
  const messages = [],
    events = [];
  let now = Date.parse("2026-12-16T08:00Z");
  const calendar = {
    mail: async (...a) => messages.push(a),
    busy: async () => [],
    insert: async (event) => events.push(event),
    declined: async () => false,
  };
  const service = bookings({
    file: ":memory:",
    origin: "https://example.org",
    recipient: "info@example.org",
    calendar,
    clock: () => now,
  });
  t.after(() => service.close());
  const call = (action, body) => service.request(action, body, "local");
  async function code(body) {
    const { id } = await call(body.kind ? "project-code" : "code", body);
    return { id, code: messages.at(-1)[2].slice(0, 6) };
  }
  return {
    messages,
    events,
    service,
    call,
    code,
    advance: (ms) => (now += ms),
  };
}
test("A proposal needs a verified address and a usable phone. Only the server selects the recipient.", async (t) => {
  const { call, code, messages, events } = setup(t);
  await assert.rejects(code({ ...proposal, phone: "123" }), { http: 400 });
  const credentials = await code({
    ...proposal,
    recipient: "unexpected@example.org",
  });
  await assert.rejects(call("confirm", { ...credentials, code: "invalid" }), {
    http: 403,
  });
  assert.equal(messages.length, 1);
  assert.ok(!messages[0][2].includes(proposal.phone));
  assert.ok((await call("confirm", credentials)).submitted);
  assert.equal(messages[1][0], "info@example.org");
  for (const field of ["phone", "brief", "zone", "callback", "email"])
    assert.ok(messages[1][2].includes(proposal[field]));
  await assert.rejects(call("confirm", credentials), { http: 410 });
  assert.equal(events.length, 0);
});
for (const action of [
  "resume",
  "forget",
  "proposal",
  "book",
  "ignore",
  "noConsent",
]) {
  test("Saved conversation and reminders — " + action, async (t) => {
    const { call, code, messages, events, advance, service } = setup(t);
    const { token } = await call(
      "confirm",
      await code({ ...saved, reminder: action !== "noConsent" }),
    );
    assert.ok(messages[1][2].includes("/project/?type=company#" + token));
    assert.ok(!messages[1][2].includes("Control"));
    if (action === "resume")
      assert.deepEqual((await call(action, { token })).turns, saved.turns);
    if (action === "forget") {
      await call(action, { token });
      await assert.rejects(call("resume", { token }), { http: 404 });
    }
    if (action === "proposal") await call("confirm", await code(proposal));
    if (action === "book") {
      const { slots } = await call("slots", {});
      const input = {
        ...proposal,
        type: "company",
        kind: undefined,
        start: slots.at(-1),
        project: "existing",
        goal: "My agreed objective",
        website: "https://example.org",
        fromConversation: true,
      };
      await call("confirm", await code(input));
      assert.ok(events[2].description.includes(input.goal));
      assert.ok(!events[2].description.includes("•"));
    }
    const count = messages.length;
    advance(3 * day - 1);
    await service.maintain();
    assert.equal(messages.length, count);
    advance(1);
    await service.maintain();
    await service.maintain();
    assert.equal(messages.length, count + (action === "ignore" ? 1 : 0));
    advance(27 * day);
    await assert.rejects(call("resume", { token }), { http: 404 });
  });
}
test("Model input omits form fields, masks common contacts, and never enables actions", async () => {
  const expected = {
    choices: ["A", "B", "C"],
    question: "Why?",
    brief: "Context",
    suggestion: "Suggestion",
    ready: false,
    propose: false,
  };
  let sent;
  const advise = advisor("example", async (url, options) => {
    sent = JSON.parse(options.body);
    return Response.json({
      output: [
        { content: [{ type: "output_text", text: JSON.stringify(expected) }] },
      ],
    });
  });
  const result = await advise({
    ...proposal,
    turns: [
      {
        question: "Why?",
        answer: "test@example.org +49 123 456789 https://example.org",
        phone: proposal.phone,
      },
    ],
  });
  assert.equal(sent.store, false);
  assert.equal(sent.tools, undefined);
  assert.doesNotMatch(sent.input, /example.org|123|Guest/);
  assert.deepEqual(result, expected);
  expected.choices = [];
  await assert.rejects(advise(saved));
});
test("All guided paths offer selectable answers and keep repository questions technical", () => {
  for (const who of [0, 1])
    for (const role of [0, 1, 2])
      for (const stage of [0, 1, 2])
        for (const scope of [0, 1, 2, 3, 4])
          for (const offer of [false, true]) {
            const questions = flow(
              { who, role, stage, scope, ai: 2, repo: 0 },
              offer,
            );
            assert.ok(questions.every((x) => x.choices.length >= 2));
            assert.equal(
              questions.some((x) => x.key === "merge"),
              !offer && stage !== 0 && role !== 0,
            );
          }
});

test("An explicit request gets a proposal option before more discovery questions", () => {
  for (const phrase of [
    "Wir brauchen ein schriftliches Angebot für die Ablösung unseres Kundenportals.",
    "I would like a written proposal.",
    "Please send a quote.",
    "Angebot",
  ])
    assert.ok(asksForProposal(phrase));
  for (const phrase of [
    "Wir brauchen kein Angebot",
    "I don't want a quote",
    "I need more control",
  ])
    assert.equal(asksForProposal(phrase), false);
});
