import test from "node:test";
import assert from "node:assert/strict";
import {
  businessLookup,
  publicDomain,
  companyDomain,
} from "../server/business.mjs";
import { normalizeInfo, describeInfo } from "../server/project-info.mjs";
import { selected, toggleTechnology } from "../src/components/technologies.mjs";
import { advisor } from "../server/advisor.mjs";

test("Skip irrelevant details, preserve zero releases, reject impossible totals", () => {
  const parse = (v) =>
    normalizeInfo(v, () => {
      throw Error("Invalid");
    });
  assert.deepEqual(
    parse({
      layout: "none",
      host: "github",
      owner: "client",
      visibility: "public",
      deployment: "offline",
      days30: "1",
    }),
    { layout: "none", deployment: "offline" },
  );
  assert.match(
    describeInfo(parse({ days7: "0", days365: "3" }), "en"),
    /7 days – 0, 365 days – 3/,
  );
  for (const data of [
    { days7: "2", days365: "1" },
    { days7: "-1" },
    { days30: "2.4" },
    { host: "unlisted" },
  ])
    assert.throws(() => parse(data));
});
test("Search allows only the verified domain and an official HTTPS citation", async () => {
  for (const s of [
    "a@b.org",
    "localhost",
    "127.0.0.1",
    "https://example.org/path",
    "example.com?token=abc",
    "file:///tmp/x",
  ])
    assert.equal(publicDomain(s), null);
  let source = "https://elsewhere.org";
  const lookup = businessLookup("fake", async (url, options) => {
    const request = JSON.parse(options.body);
    assert.deepEqual(request.tools[0].filters.allowed_domains, [
      "progwise.net",
    ]);
    assert.equal(request.input, "progwise.net");
    assert.equal(request.store, false);
    return Response.json({
      output: [
        {
          content: [
            {
              type: "output_text",
              text: "What matters? ([source](" + source + "))",
              annotations: [{ type: "url_citation", url: source }],
            },
          ],
        },
      ],
    });
  });
  assert.equal(await lookup("progwise.net", "en"), null);
  source = "https://www.progwise.net/about?utm_source=openai";
  assert.deepEqual(await lookup("progwise.net", "en"), {
    question: "What matters?",
    choices: [
      "Still planning",
      "In development",
      "Already in use",
      "Migrate existing software to a new stack",
      "Something else",
    ],
    source: "https://www.progwise.net/about",
  });
});
test("Model controls phases independently of project status and can skip to time selection", async () => {
  const note = {
    stage: "migration",
    focus: "technical",
    brief: "Move from Java",
    conversationStage: "B",
    question: "Which target stack?",
    choices: ["Still undecided"],
    technologies: ["JavaScript", "TypeScript", "JavaScript"],
    stackInput: true,
    ready: true,
    propose: false,
    showSlots: false,
  };
  let input;
  const ask = advisor("example", async (_, options) => {
    const body = JSON.parse(options.body);
    assert.ok(body.text.format.schema.required.includes("conversationStage"));
    input = JSON.parse(body.input);
    return Response.json({
      output: [
        { content: [{ type: "output_text", text: JSON.stringify(note) }] },
      ],
    });
  });
  const turns = [
    {
      conversationStage: "A",
      question: "Status?",
      answer: "Migrating from Java.",
    },
  ];
  const run = () =>
    ask({ lang: "en", type: "developer", turns, info: { host: "forgejo" } });
  const first = await run();
  assert.equal(input.previousStage, "A");
  assert.equal(input.projectDetails.host, "forgejo");
  assert.equal(first.conversationStage, "B");
  assert.equal(first.stage, "migration");
  assert.equal(first.stackInput, true);
  assert.deepEqual(first.choices, [
    "JavaScript",
    "TypeScript",
    "Still undecided",
  ]);
  turns.push({
    conversationStage: first.conversationStage,
    question: first.question,
    answer: "Show me times",
  });
  Object.assign(note, {
    question: "Choose a time.",
    conversationStage: "D",
    stackInput: false,
    choices: [],
    showSlots: true,
  });
  assert.equal((await run()).showSlots, true);
  assert.equal(input.previousStage, "B");
  for (const answer of [
    "I decide and want to discuss where to start.",
    "I don't want to book now.",
    "Ich möchte keinen Termin buchen.",
  ]) {
    turns.at(-1).answer = answer;
    assert.equal((await run()).showSlots, false);
  }
  turns.at(-1).answer = "Zeigen Sie mir bitte freie Termine.";
  assert.equal((await run()).showSlots, true);
  turns.at(-1).answer = "I don't want a meeting.";
  const stopped = await run();
  assert.equal(stopped.ready, false);
  assert.deepEqual(stopped.choices, []);
  turns.at(-1).answer = "Show me times";
  for (const answer of [
    "Can I see free times? Not tomorrow though",
    "Zeig mir freie Termine, nicht diese Woche",
  ]) {
    turns.at(-1).answer = answer;
    assert.equal((await run()).showSlots, true);
  }
  note.conversationStage = "C";
  assert.equal((await run()).showSlots, false);
  note.conversationStage = "invalid";
  await assert.rejects(run, /Invalid preparation note/);
});

test("Shared mailboxes and test addresses do not suggest a business", () => {
  for (const d of [
    "gmail.com",
    "hotmail.co.uk",
    "gmx.de",
    "icloud.com",
    "privaterelay.appleid.com",
    "yahoo.fr",
    "example.org",
    "mail.web.de",
    "127.0.0.1",
    "localhost",
    "outlook.de",
  ])
    assert.equal(companyDomain("a@" + d), null, d);
  assert.equal(companyDomain("a+b@Progwise.net"), "progwise.net");
});

test("No topic suggestions for uncertain, incomplete or untrusted search results", async () => {
  for (const text of [
    "UNKNOWN",
    "How can we help?\nExtra line",
    "What matters?\nA\nA",
    "What matters?\nhttps://unrelated.org\nB",
    "Unverified assertion.\nA\nB",
  ]) {
    const lookup = businessLookup("fake", async () =>
      Response.json({
        output: [
          {
            content: [
              {
                type: "output_text",
                text,
                annotations: [
                  { type: "url_citation", url: "https://www.progwise.net/" },
                ],
              },
            ],
          },
        ],
      }),
    );
    assert.equal(await lookup("progwise.net", "de", "company"), null);
  }
});

test("Only explicitly verified aliases change the public domain searched", async () => {
  const domains = [];
  const lookup = businessLookup(
    "fake",
    async (url, options) => {
      const request = JSON.parse(options.body);
      domains.push(request.input);
      assert.deepEqual(request.tools[0].filters.allowed_domains, [
        request.input,
      ]);
      return Response.json({ output: [] });
    },
    "old.example.org=new.example.com",
  );
  for (const domain of ["old.example.org", "notold.example.org", "example.org"])
    await lookup(domain, "de", "company");
  assert.deepEqual(domains, [
    "new.example.com",
    "notold.example.org",
    "example.org",
  ]);
  assert.throws(() =>
    businessLookup(
      "fake",
      fetch,
      "old.example.org=unrelated.example.com/private",
    ),
  );
});

test("Technology selections remain editable and can be combined with unlisted tools", () => {
  let draft = toggleTechnology("", "JavaScript");
  assert.equal(selected(draft, "Java"), false);
  draft = toggleTechnology(draft, "TypeScript");
  draft += ", Rust, PostgreSQL";
  assert.equal(
    toggleTechnology(draft, "JavaScript"),
    "TypeScript, Rust, PostgreSQL",
  );
  assert.equal(toggleTechnology("python, Go", "Python"), "Go");
  assert.equal(toggleTechnology("C#, ", ".NET"), "C#, .NET");
  assert.equal(toggleTechnology("Java", "Java"), "");
});
