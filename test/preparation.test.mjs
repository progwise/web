import test from "node:test";
import assert from "node:assert/strict";
import { advisor } from "../server/advisor.mjs";
test("Preparation summaries use a dedicated schema and redact links and personal identifiers in both languages", async () => {
  for (const lang of ["de", "en"]) {
    const summary =
      lang === "de"
        ? "Wir prüfen Rechnungen von Hand."
        : "We review invoices manually.";
    const criteria =
      lang === "de"
        ? "Mindestens 40 von 50. Keine Abweichung übersehen."
        : "At least 40 out of 50. No discrepancies missed.";
    const sections = {
      situation: summary,
      impact: "",
      solution: "",
      constraints: "",
      criteria,
      questions: "",
    };
    const ask = advisor("test", async (url, options) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      const body = JSON.parse(options.body);
      assert.equal(body.store, false);
      assert.equal(body.text.format.name, "preparation_summary");
      assert.deepEqual(body.text.format.schema.required, Object.keys(sections));
      assert.match(body.instructions, lang === "de" ? /German/ : /English/);
      assert.doesNotMatch(body.input, /anna@example|example.org|123456789/);
      assert.equal(JSON.parse(body.input).conversation.length, 2);
      return Response.json({
        output: [
          {
            content: [{ type: "output_text", text: JSON.stringify(sections) }],
          },
        ],
      });
    });
    const result = await ask({
      lang,
      preparationTopic: "Invoices",
      summarize: true,
      turns: [
        {
          question: "What?",
          answer: "anna@example.org https://example.org 123456789",
        },
        { question: "How?", answer: summary },
      ],
    });
    const headings =
      lang === "de"
        ? ["Ausgangssituation", "Erfolgskriterien"]
        : ["Current situation", "Success criteria"];
    assert.equal(
      result.summary,
      headings[0] + "\n" + summary + "\n\n" + headings[1] + "\n" + criteria,
    );
  }
});
test("preparation asks a question about a confirmed call without offering earlier booking actions", async () => {
  const ask = advisor("test", async (_, options) => {
    const body = JSON.parse(options.body);
    assert.deepEqual(body.text.format.schema.required, ["question", "ready"]);
    assert.equal(body.store, false);
    assert.doesNotMatch(body.input, /anna@example/);
    return Response.json({
      output: [
        {
          content: [
            {
              type: "output_text",
              text: JSON.stringify({
                question: "Wie gehen Sie heute vor?",
                ready: false,
              }),
            },
          ],
        },
      ],
    });
  });
  const input = {
    lang: "de",
    turns: [
      { question: "Worum geht es?", answer: "Rechnungen anna@example.org" },
    ],
  };
  await assert.rejects(ask(input), /Missing appointment topic/);
  assert.deepEqual(await ask({ ...input, preparationTopic: "Website" }), {
    question: "Wie gehen Sie heute vor?",
    ready: false,
  });
});

test("unrelated answers need clarification instead of an invented or failed summary", async () => {
  const ask = advisor("test", async () =>
    Response.json({
      output: [
        {
          content: [
            {
              type: "output_text",
              text: JSON.stringify({
                situation: "",
                impact: "",
                solution: "",
                constraints: "",
                criteria: "",
                questions: "",
              }),
            },
          ],
        },
      ],
    }),
  );
  const result = await ask({
    lang: "en",
    preparationTopic: "AI",
    turns: ["Weihnachten", "Kirchenbesuche", "Atheismus"].map((answer) => ({
      answer,
      question: "What is your goal?",
    })),
    summarize: true,
  });
  assert.deepEqual(result, { needsContext: true });
});
