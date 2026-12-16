import test from "node:test";
import assert from "node:assert/strict";
import { bookings } from "../server/bookings.mjs";
import { advisor } from "../server/advisor.mjs";
import { day, google } from "../server/calendar.mjs";
import { asksForProposal } from "../src/components/questions.mjs";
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
function setup(t, advise) {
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
    advise,
    calendar,
    clock: () => now,
  });
  t.after(() => service.close());
  const call = (action, body) => service.request(action, body, "local");
  async function code(body) {
    const { id } = await call(body.kind ? "project-code" : "code", body);
    if (body.kind === "contact") {
      const [, request, secret] = messages
        .at(-1)[2]
        .match(/#start=([a-f0-9]{40})\.([a-f0-9]{40})/);
      return { id: request, code: secret };
    }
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
    await assert.rejects(call("resume", { token }), { http: 401 });
    const { session } = await call("confirm", await code(identity));
    if (action === "resume")
      assert.deepEqual(
        (await call(action, { token, session })).turns,
        saved.turns,
      );
    if (action === "forget") {
      await call(action, { token, session });
      await assert.rejects(call("resume", { token, session }), { http: 404 });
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
    const renewed = await call("confirm", await code(identity));
    await assert.rejects(call("resume", { token, ...renewed }), { http: 404 });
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
const identity = {
  ...proposal,
  kind: "contact",
  name: "Robin Example",
  company: "Acme (Europe)",
};
test("AI requires a verified contact on every call, strips contact fields and expires after two hours", async (t) => {
  const seen = [];
  const { call, code, advance } = setup(t, async (input) => {
    seen.push(input);
    return { question: "What happened?" };
  });
  for (const key of ["name", "email", "company"])
    await assert.rejects(code({ ...identity, [key]: " " }), { http: 400 });
  const credentials = await code(identity);
  const turns = [
    {
      question: "What can we do for you?",
      answer: "Robin Example at Acme (Europe) " + identity.email,
    },
  ];
  for (const action of ["discuss", "project-submit", "project-book", "resume"])
    await assert.rejects(
      call(action, { ...identity, turns, session: credentials.id }),
      { http: 401 },
    );
  assert.equal(seen.length, 0);
  const { session } = await call("confirm", credentials);
  await assert.rejects(call("confirm", credentials), { http: 410 });
  await call("discuss", { ...identity, turns, session });
  assert.equal(seen.length, 1);
  assert.doesNotMatch(JSON.stringify(seen), /Robin|Acme|example.org/);
  advance(120 * 60000);
  await assert.rejects(call("discuss", { ...identity, turns, session }), {
    http: 401,
  });
});
test("One verification covers a reviewed proposal, saved conversation and calendar invitation, always for the verified contact", async (t) => {
  const { call, code, messages, events } = setup(t);
  const { session } = await call("confirm", await code(identity));
  const fake = { name: "Fake", company: "Unknown", email: "other@example.org" };
  const { token } = await call("project-submit", {
    ...saved,
    ...fake,
    session,
  });
  assert.equal(messages[1][0], identity.email);
  assert.deepEqual(
    (await call("resume", { session, token })).turns,
    saved.turns,
  );
  await call("project-submit", { ...proposal, ...fake, session });
  assert.equal(messages[2][0], "info@example.org");
  assert.ok(messages[2][2].includes(identity.company));
  assert.ok(!messages[2][2].includes(fake.email));
  const { slots } = await call("slots", {});
  const book = {
    ...proposal,
    ...fake,
    session,
    project: "new",
    website: "https://example.org",
    goal: "Discuss ownership",
    start: slots[0],
  };
  await call("project-book", book);
  assert.equal(events[2].attendees[0].email, identity.email);
  assert.ok(events[2].description.includes(identity.name));
  assert.equal(messages.length, 3);
  const second = await call("confirm", await code({ ...identity, ...fake }));
  await assert.rejects(call("resume", { ...second, token }), {
    http: 404,
  });
});
for (const type of ["company", "developer"])
  for (const lang of ["de", "en"])
    test(
      "A single-use email link opens the " +
        type +
        " " +
        lang +
        " chat independently of the original browser",
      async (t) => {
        const { call, service, messages, advance } = setup(t);
        const result = await call("project-code", { ...identity, lang, type });
        assert.deepEqual(result, { sent: true });
        const [, subject, text, action] = messages[0];
        assert.ok(subject.includes("Progwise"));
        assert.doesNotMatch(
          subject + text,
          /Michael|Vogt|KI[- ]?Assistent|AI assistant/i,
        );
        assert.ok(
          text.startsWith(lang === "de" ? "Hallo Robin," : "Hi Robin,"),
        );
        assert.ok(text.includes(lang === "de" ? "20-minütige" : "20-minute"));
        assert.ok(
          text.includes(
            type === "company"
              ? lang === "de"
                ? "Ihr Projekt"
                : "your project"
              : lang === "de"
                ? "Kundenprojekten"
                : "client projects",
          ),
        );
        assert.ok(text.includes(action.url));
        const link = new URL(action.url);
        assert.equal(
          link.pathname,
          lang === "de" ? "/de/project/" : "/project/",
        );
        assert.equal(link.search, "?type=" + type);
        assert.equal(
          action.label,
          lang === "de" ? "Gespräch vorbereiten" : "Prepare for your call",
        );
        const [id, secret] = link.hash.slice(7).split(".");
        assert.match(secret, /^[a-f0-9]{40}$/);
        const redeem = () =>
          service.request("confirm", { id, code: secret }, "second-browser");
        const verified = await redeem();
        assert.equal(verified.contact.name, identity.name);
        assert.equal(verified.contact.email, identity.email);
        await assert.rejects(redeem(), { http: 410 });
        await call("project-code", { ...identity, lang, type });
        const [newId, newSecret] = new URL(messages[1][3].url).hash
          .slice(7)
          .split(".");
        advance(600000);
        await assert.rejects(call("confirm", { id: newId, code: newSecret }), {
          http: 410,
        });
      },
    );
test("A saved chat follows its email verification link to the new browser", async (t) => {
  const { call, code } = setup(t);
  const { session } = await call("confirm", await code(identity));
  const savedChat = await call("project-submit", { session, ...saved });
  const visitor = await call(
    "confirm",
    await code({ ...identity, resume: savedChat.token }),
  );
  assert.equal(visitor.resume, savedChat.token);
  assert.deepEqual(
    (await call("resume", { token: visitor.resume, session: visitor.session }))
      .turns,
    saved.turns,
  );
});

test("Plain text and HTML chat invitations contain the same link", async () => {
  let raw;
  const mailer = google(
    { CALENDAR_OWNER: "host@example.org" },
    async (url, options) => {
      if (url.includes("oauth2"))
        return Response.json({ access_token: "test", expires_in: 3600 });
      raw = Buffer.from(JSON.parse(options.body).raw, "base64url").toString();
      return Response.json({});
    },
  );
  const url = "https://example.org/de/project/?type=company#start=abcd.1234";
  const text = "Hallo!\n\n" + url;
  await mailer.mail("person@example.org", "Chat", text, {
    url,
    label: "Gespräch vorbereiten",
  });
  assert.ok(raw.startsWith("From: Progwise <host@example.org>"));
  assert.match(raw, /multipart\/alternative/);
  const parts = raw
    .split("Content-Transfer-Encoding: base64\r\n\r\n")
    .slice(1)
    .map((s) => Buffer.from(s.split("\r\n--")[0], "base64").toString());
  assert.equal(parts[0], text);
  assert.ok(parts[1].includes('href="' + url + '"'));
  assert.ok(parts[1].includes("Gespräch vorbereiten"));
});
