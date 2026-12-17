import test from "node:test";
import assert from "node:assert/strict";
import { advisor } from "../server/advisor.mjs";
import { copiesReference, searchKnowledge } from "../server/knowledge.mjs";
const knowledge = {
  de: "Vollständiger deutscher Testkontext",
  en: "Entire English test context",
};
for (const lang of ["en", "de"])
  for (const type of ["developer", "company"]) {
    test(
      lang +
        " " +
        type +
        " searches the configured store and passes retrieved evidence and visitor questions to the model",
      async () => {
        let searches = 0;
        const ask = advisor(
          "example",
          async (url, { body }) => {
            const request = JSON.parse(body);
            if (url.endsWith("/search")) {
              searches++;
              assert.equal(
                url,
                "https://api.openai.com/v1/vector_stores/vs_test/search",
              );
              return Response.json({
                data:
                  searches > 2
                    ? []
                    : [
                        {
                          filename: "private.pdf",
                          content: [{ type: "text", text: knowledge[lang] }],
                        },
                      ],
              });
            }
            assert.equal(
              JSON.parse(request.input).reference,
              searches > 2 ? "" : knowledge[lang],
            );
            assert.ok(!body.includes("private.pdf"));
            assert.ok(!request.instructions.includes(knowledge[lang]));
            assert.equal(request.store, false);
            assert.match(request.instructions, /<facts>/);
            assert.doesNotMatch(request.instructions, /Developer notes|\{\{/);
            const { latest } = JSON.parse(request.input);
            const note = {
              stage: "unknown",
              covered: [],
              brief: "Open",
              done: false,
              skipTechnical: false,
              focus: "unclear",
              conversationStage: "A",
              information: true,
              technologies: [],
              question: "Test response " + searches,
              choices: [
                latest.message,
                "What happens next?",
                "What happens next?",
                "Who checks the change?",
              ],
            };
            return Response.json({
              output: [
                {
                  content: [
                    { type: "output_text", text: JSON.stringify(note) },
                  ],
                },
              ],
            });
          },
          "gpt-5.4",
          "vs_test",
        );
        const turns = [
          {
            answer: "Stage?",
            question:
              lang === "de"
                ? "Ich will nur wissen was Progwise anbietet"
                : "Just tell me what Progwise offers",
          },
        ];
        const first = await ask({ lang, type, turns });
        assert.equal(first.question, "Test response 1");
        assert.deepEqual(first.choices, [
          "What happens next?",
          "Who checks the change?",
        ]);
        assert.equal(first.information, true);
        assert.equal(first.ready, false);
        turns.push({
          question: first.question,
          answer: first.choices[0],
          selected: true,
        });
        const next = await ask({ lang, type, turns });
        assert.equal(next.question, "Test response 2");
        assert.ok(!next.choices.includes(first.choices[0]));
        const empty = await ask({ lang, type, turns });
        assert.equal(searches, 3);
        assert.equal(empty.question, "Test response 3");
        assert.equal(empty.conversationStage, "A");
      },
    );
  }
test("Copied internal passages are detected across punctuation and line breaks", () => {
  const sentence =
    "This is a fictional document with a long passage and several more words for testing";
  assert.ok(
    copiesReference(
      sentence.toUpperCase(),
      sentence.replace("document", "document,\n"),
    ),
  );
  assert.ok(!copiesReference("A short paraphrase", sentence));
});
test("Invalid store IDs are rejected before sending a request", () => {
  assert.throws(() => advisor("test", fetch, "gpt-5.4", "../other"));
});

test("A shared phrase is allowed in an original explanation but an extended copy is blocked", () => {
  const phrase =
    "The reviewer checks the fix against the original requirements and records the result independently";
  const passage =
    phrase +
    " and then the maintainer decides whether to accept the change into the project";
  assert.equal(
    copiesReference(
      phrase +
        " Imagine a second approval on purchases where the amount equals the limit. Who decided whether that counts?",
      passage,
    ),
    false,
  );
  assert.equal(
    copiesReference(
      passage + " This is an example of a long passage.",
      passage,
    ),
    true,
  );
});

for (const repeated of [false, true, "long"])
  test(
    "Copied or oversized answer gets one rewrite, repeat=" + repeated,
    async () => {
      const source =
        "A detailed example from a project showing how the team checks and documents a decision before release";
      const answer = "Who verifies the fix?";
      let searches = 0,
        calls = 0;
      const ask = advisor(
        "example",
        async (url, { body }) => {
          if (url.endsWith("/search")) {
            searches++;
            return Response.json({
              data: [{ content: [{ type: "text", text: source }] }],
            });
          }
          const request = JSON.parse(body);
          calls++;
          if (calls === 2) assert.match(request.instructions, /prior draft/);
          const note = {
            stage: "existing",
            focus: "technical",
            brief: calls === 1 ? "Original" : "Changed",
            covered: ["goal"],
            skipTechnical: false,
            done: false,
            conversationStage: "B",
            technologies: [],
            question:
              calls === 1 && repeated === "long"
                ? "explanation ".repeat(61)
                : calls === 1 || repeated === true
                  ? source
                  : "The reviewer who reported it.",
            choices: [
              "Who verifies the fix?",
              "When is it released?",
              "Where is that recorded?",
            ],
          };
          return Response.json({
            output: [
              {
                content: [{ type: "output_text", text: JSON.stringify(note) }],
              },
            ],
          });
        },
        "gpt-5.4",
        "vs_test",
      );
      const reply = await ask({
        lang: "en",
        type: "developer",
        turns: [{ question: "Stage?", answer }],
      });
      assert.equal(calls, 2);
      assert.equal(searches, 1);
      assert.equal(reply.brief, "Original");
      assert.ok(!JSON.stringify(reply).includes(source));
      if (repeated !== true) {
        assert.equal(reply.question, "The reviewer who reported it.");
        assert.deepEqual(reply.choices, [
          "When is it released?",
          "Where is that recorded?",
        ]);
      } else assert.deepEqual(reply.choices, []);
    },
  );

for (const lang of ["de", "en"])
  test(
    lang + " promotes a relevant FAQ beyond the first five hits",
    async () => {
      const hit = (filename, score, text) => ({
        filename,
        score,
        content: [{ type: "text", text }],
      });
      const data = [
        hit("verq.pdf", 1, "process"),
        hit(
          lang === "de" ? "progwise-faq-en.md" : "progwise-faq-de.md",
          0.99,
          "translated",
        ),
        ...[1, 2, 3].map((i) => hit("verq.pdf", 0.95, String(i))),
        hit(`progwise-faq-${lang}.md`, 0.8, "local"),
      ];
      const search = () =>
        searchKnowledge(
          "vs_test",
          "test",
          "query",
          async (_, { body }) => {
            assert.equal(JSON.parse(body).max_num_results, 20);
            return Response.json({ data });
          },
          lang,
        );
      assert.deepEqual((await search()).split("\n\n"), [
        "local",
        "process",
        "translated",
        "1",
        "2",
      ]);
      data.at(-1).score = 0.1;
      assert.deepEqual((await search()).split("\n\n"), [
        "process",
        "translated",
        "1",
        "2",
        "3",
      ]);
    },
  );

test("Only the public Progwise inbox is allowed in a visible reply", async () => {
  const turns = [{ question: "Stage?", answer: "Where can I apply?" }];
  for (const address of [
    "info@progwise.net",
    "other@example.org",
    "info@progwise.net.example.org",
  ]) {
    const note = {
      stage: "unknown",
      focus: "unclear",
      brief: "Open",
      covered: [],
      done: false,
      skipTechnical: false,
      conversationStage: "A",
      technologies: [],
      question: "Send your application to " + address + ".",
      choices: [],
    };
    const ask = advisor("test", async () =>
      Response.json({
        output: [
          { content: [{ type: "output_text", text: JSON.stringify(note) }] },
        ],
      }),
    );
    const reply = ask({ lang: "en", type: "company", turns });
    if (address === "info@progwise.net")
      assert.equal((await reply).question, note.question);
    else await assert.rejects(reply, /Invalid preparation note/);
  }
});
