import test from "node:test";
import assert from "node:assert/strict";
import { bookings } from "../server/bookings.mjs";
import { advisor } from "../server/advisor.mjs";
import { mailjet } from "../server/mailjet.mjs";
import { team } from "../server/team.mjs";
import { day } from "../server/calendar.mjs";
import { asksForProposal } from "../src/components/questions.mjs";
test("An unconfigured roster never recommends the brand as a person", () => {
  const roster = team({});
  for (const focus of ["unclear", "technical", "business", "mixed"]) {
    assert.deepEqual(roster.recommend(focus), {
      id: "primary",
      name: "Progwise",
      presentation: "generic",
    });
  }
});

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
function setup(t, advise, options = {}) {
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
    captcha: { sitekey: "test", verify: async () => true },
    origin: "https://example.org",
    recipient: "info@example.org",
    advise,
    calendar,
    ...options,
    members: [
      { id: "primary", name: "Primary", calendar, business: 3, technical: 5 },
      ...(options.members ?? [
        {
          id: "alternate",
          name: "Alternate",
          business: 5,
          technical: 1,
          active: false,
        },
      ]),
    ],
    clock: () => now,
  });
  t.after(() => service.close());
  const call = (action, body) =>
    service.request(action, { captcha: crypto.randomUUID(), ...body }, "local");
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
    stage: "existing",
    covered: ["goal"],
    question: "Welche Programmiersprachen?",
    stackInput: true,
    technologies: ["Python"],
    choices: [],
    conversationStage: "B",
    skipTechnical: false,
    done: false,
    focus: "technical",
    brief: "Context",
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
  assert.match(result.question, /Programmiersprachen/);
  assert.equal(result.ready, false);
  assert.ok(result.choices.includes("Python"));
  expected.stage = "invalid";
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
  let message;
  const mailer = mailjet(
    {
      MAILJET_API_KEY: "key",
      MAILJET_SECRET_KEY: "secret",
      MAILJET_FROM: "host@example.org",
    },
    async (url, options) => {
      assert.equal(url, "https://api.mailjet.com/v3.1/send");
      assert.equal(
        options.headers.authorization,
        "Basic " + Buffer.from("key:secret").toString("base64"),
      );
      [message] = JSON.parse(options.body).Messages;
      return Response.json({ Messages: [{ Status: "success" }] });
    },
  );
  const url = "https://example.org/de/project/?type=company#start=abcd.1234";
  const text = "Hallo!\n\n" + url;
  await mailer("person@example.org", "Chat", text, {
    url,
    label: "Gespräch vorbereiten",
  });
  assert.equal(message.From.Email, "host@example.org");
  assert.equal(message.TrackClicks, "disabled");
  assert.equal(message.TrackOpens, "disabled");
  const parts = [message.TextPart, message.HTMLPart];
  assert.equal(parts[0], "Hallo!\n\nGespräch vorbereiten\n" + url);
  assert.ok(parts[1].includes('href="' + url + '"'));
  assert.ok(parts[1].includes("Gespräch vorbereiten"));
});

test("Automatic lookup uses only the verified company domain, language and audience", async (t) => {
  const lookups = [];
  const { call, code } = setup(t, undefined, {
    lookup: async (...args) => {
      lookups.push(args);
      return { question: "Topic?" };
    },
  });
  const body = {
    domain: "other.com",
    email: "else@example.com",
    lang: "de",
    type: "developer",
  };
  await assert.rejects(call("business", body), { http: 401 });
  const { session } = await call(
    "confirm",
    await code({ ...identity, email: "person+tag@Progwise.net" }),
  );
  assert.deepEqual(lookups, []);
  await call("business", { ...body, session, turns: saved.turns });
  assert.deepEqual(lookups, [["progwise.net", "de", "developer"]]);
  await assert.rejects(call("business", { ...body, session }), { http: 429 });
  const generic = await call(
    "confirm",
    await code({ ...identity, email: "someone@gmail.com" }),
  );
  assert.deepEqual(
    await call("business", { ...body, session: generic.session }),
    { unavailable: true },
  );
  assert.equal(lookups.length, 1);
});
test("Search errors leave the verified visitor able to book", async (t) => {
  const { call, code } = setup(t, undefined, {
    lookup: async () => {
      throw Error("offline");
    },
  });
  const { session } = await call(
    "confirm",
    await code({ ...identity, email: "person@progwise.net" }),
  );
  assert.deepEqual(
    await call("business", { session, lang: "en", type: "company" }),
    { unavailable: true },
  );
  assert.ok((await call("project-slots", { session })).slots.length);
});

const info = {
  layout: "mono",
  visibility: "private",
  host: "github",
  owner: "supplier",
  deployment: "approval",
  days7: "0",
  days30: "2",
  days365: "23",
};
test("Reviewed project details survive save, proposal and booking. Internal match stays out of the invitation", async (t) => {
  const { call, code, events, messages } = setup(t, async () => ({
    focus: "business",
  }));
  const { session } = await call("confirm", await code(identity));
  await call("discuss", { ...saved, session, info });
  const { token } = await call("project-submit", {
    ...saved,
    session,
    info,
    focus: "business",
  });
  const restored = await call("resume", { token, session });
  assert.deepEqual(restored.info, info);
  assert.equal(restored.focus, "business");
  await call("project-submit", { ...proposal, session, info });
  assert.match(messages.at(-1)[2], /GitHub/);
  const result = await call("project-slots", { session, focus: "business" });
  assert.equal(result.host.name, "Primary");
  assert.equal(result.host.presentation, "single");
  assert.doesNotMatch(JSON.stringify(result), /Alternate/);
  const booking = {
    type: "company",
    lang: "en",
    callLanguage: "de",
    session,
    focus: "business",
    info,
    project: "existing",
    goal: "Reduce costs",
    website: "https://example.org",
    start: result.slots[0],
  };
  await assert.rejects(
    call("project-book", { ...booking, host: "alternate" }),
    {
      http: 409,
    },
  );
  await call("project-book", { ...booking, host: result.host.id });
  assert.match(events[0].description, /Alternate/);
  assert.equal(events[0].attendees, undefined);
  assert.doesNotMatch(events[2].description, /Alternate/);
  for (const item of [
    "Monorepo",
    "GitHub",
    "Privat",
    "7 Tage – 0",
    "30 Tage – 2",
    "365 Tage – 23",
  ])
    assert.ok(events[2].description.includes(item), item);
});

test("An enabled specialist uses their own calendar through rescheduling and cancellation", async (t) => {
  const inserted = [],
    removed = [];
  const calendar = {
    busy: async () => [],
    insert: async (event) => inserted.push(event),
    remove: async (id) => removed.push(id),
  };
  let analysis = "technical";
  const { call, code, events } = setup(t, async () => ({ focus: analysis }), {
    members: [
      { id: "sample", name: "Sample", technical: 1, business: 5, calendar },
    ],
  });
  const { session } = await call("confirm", await code(identity));
  assert.equal(
    (await call("project-slots", { session, focus: "business" })).focus,
    "unclear",
  );
  for (const focus of ["technical", "mixed"]) {
    analysis = focus;
    await call("discuss", { ...saved, session });
    assert.equal(
      (await call("project-slots", { session, focus: "business" })).host.id,
      "primary",
    );
  }
  analysis = "business";
  await call("discuss", { ...saved, session });
  const { host, slots } = await call("project-slots", { session });
  assert.equal(host.id, "sample");
  assert.equal(host.presentation, "team");
  const booked = await call("project-book", {
    session,
    host: host.id,
    focus: "business",
    lang: "en",
    type: "company",
    project: "existing",
    goal: "Workflows",
    website: "https://example.org",
    start: slots[0],
  });
  const moved = await call("move", { secret: booked.secret, start: slots[2] });
  await call("cancel", { secret: moved.secret });
  assert.equal(events.length, 0);
  assert.equal(inserted.length, 6);
  assert.deepEqual(removed.sort(), inserted.map((x) => x.id).sort());
});

test("Reload recovers only the verified contact without extending the two-hour expiry", async (t) => {
  const { call, code, advance, messages } = setup(t);
  const { session, contact, expires } = await call(
    "confirm",
    await code(identity),
  );
  assert.ok(Number.isFinite(expires));
  await assert.rejects(call("project-session", { session: "invalid" }), {
    http: 401,
  });
  advance(119 * 60000);
  assert.deepEqual(
    await call("project-session", { session, email: "other@example.org" }),
    { contact },
  );
  advance(60000);
  await assert.rejects(call("project-session", { session }), { http: 401 });
  assert.equal(messages.length, 1);
});

test("Only a new visitor question can add an answer to the next intake prompt", async (t) => {
  let latest;
  const question = "Wie ist denn der Progwise Prozess genau definiert ?";
  const answer = "Wir vereinbaren vorab, wie wir das Ergebnis prüfen.";
  const note = {
    focus: "technical",
    stage: "unknown",
    covered: [],
    skipTechnical: false,
    done: false,
    brief: "Projekt offen",
    conversationStage: "A",
    question: answer,
    choices: [],
    technologies: [],
  };
  const advise = advisor("example", async (url, options) => {
    const body = JSON.parse(options.body);
    latest = JSON.parse(body.input).latest;
    const draft = body.instructions.includes("prior draft")
      ? { ...note, question: "Was ist der Grund für den Wechsel?" }
      : note;
    return Response.json({
      output: [
        { content: [{ type: "output_text", text: JSON.stringify(draft) }] },
      ],
    });
  });
  const { call, code } = setup(t, advise);
  const { session } = await call("confirm", await code(identity));
  const turns = [
    {
      question: "Wo steht das Kundenprojekt gerade?",
      answer: question,
      choice: -1,
    },
  ];
  const discuss = () =>
    call("discuss", { lang: "de", type: "developer", turns, session });
  const first = await discuss();
  assert.ok(first.question.startsWith(answer));
  note.stage = "migration";
  const migration = "Bestehende Software auf einen neuen Stack migrieren";
  turns.push({ question: first.question, answer: migration, choice: 3 });
  // Simulate the model repeating the earlier answer, even with an incorrect attribution.

  assert.equal(
    (await discuss()).question,
    "Was ist der Grund für den Wechsel?",
  );
  assert.equal(latest.selected, true);
  turns.at(-1).choice = -1;

  assert.equal(
    (await discuss()).question,
    "Was ist der Grund für den Wechsel?",
  );
  assert.equal(latest.selected, false);
  turns.push({
    question: "Was ist der Grund für den Wechsel?",
    answer: "Wie läuft die Freigabe ab?",
    choice: -1,
  });

  note.question = "Die Bereitstellung wird separat freigegeben.";
  assert.ok((await discuss()).question.startsWith(note.question));
});

test("Mask standalone contact terms without damaging longer words", async (t) => {
  let seen;
  const { code, call } = setup(t, async (input) => {
    seen = input.turns[0].answer;
    return {};
  });
  const { session } = await call(
    "confirm",
    await code({ ...identity, company: "Data", name: "Bau" }),
  );
  await call("discuss", {
    ...identity,
    session,
    turns: [{ question: "?", answer: "Data, Bau. Database Baustelle Überbau" }],
  });
  assert.equal(seen, "[private], [private]. Database Baustelle Überbau");
});
test("Mailjet rejects incomplete configuration and failed message statuses", async () => {
  assert.throws(() => mailjet({}));
  for (const status of [200, 401]) {
    const send = mailjet(
      {
        MAILJET_API_KEY: "key",
        MAILJET_SECRET_KEY: "secret",
        MAILJET_FROM: "mail@example.org",
      },
      async () =>
        Response.json({ Messages: [{ Status: "error" }] }, { status }),
    );
    await assert.rejects(
      send("visitor@example.org", "subject", "text"),
      /Mailjet send failed/,
    );
  }
});

test("Both verification paths share capacity and leave room for verified follow-ups", async (t) => {
  const { call, code, messages } = setup(t, undefined, {
    dailyMailLimit: 3,
    mailReserve: 1,
  });
  const { session } = await call("confirm", await code(identity));
  await call("code", {
    ...identity,
    website: "https://example.org",
    goal: "test",
    project: "new",
    start: Date.parse("2026-12-16T14:30Z"),
  });
  await assert.rejects(code({ ...identity, email: "another@example.org" }), {
    http: 429,
  });
  await call("project-submit", { ...proposal, session });
  await assert.rejects(call("project-submit", { ...saved, session }), {
    http: 429,
  });
  assert.equal(messages.length, 3);
  assert.match(messages[2][1], /proposal/);
});
