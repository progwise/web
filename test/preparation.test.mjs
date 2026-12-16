import test from "node:test";
import assert from "node:assert/strict";
import {
  businessLookup,
  publicDomain,
  companyDomain,
} from "../server/business.mjs";
import { normalizeInfo, describeInfo } from "../server/project-info.mjs";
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
              text:
                "What matters? ([source](" + source + "))\nTesting\nDelivery",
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
    choices: ["Testing", "Delivery", "Something else"],
    source: "https://www.progwise.net/about",
  });
});
test("After three discovery questions the model must stop asking. Meeting actions remain outside generated text", async () => {
  const ask = advisor(
    "example",
    async (url, options) => {
      const body = JSON.parse(options.body);
      assert.equal(body.model, "gpt-5.4");
      assert.ok(
        !body.text.format.schema.properties.mode.enum.includes("discover"),
      );
      const reply = {
        focus: "business",
        mode: "call",
        insight: "Check the recurring charges.",
        followUp: "We can compare your last two invoices in 20 minutes.",
        choices: [],
        brief: "I need to understand costs.",
      };
      return Response.json({
        output: [
          { content: [{ type: "output_text", text: JSON.stringify(reply) }] },
        ],
      });
    },
    "gpt-5.4",
  );
  const reply = await ask({
    lang: "en",
    type: "company",
    turns: Array(4).fill({ question: "Why?", answer: "Cost" }),
  });
  assert.equal(reply.ready, true);
  assert.deepEqual(reply.choices, []);
  assert.match(reply.question, /recurring charges.*invoices/);
  assert.equal(reply.focus, "business");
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
    "How can we help?",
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
