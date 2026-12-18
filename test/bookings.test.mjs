import test from "node:test";
import assert from "node:assert/strict";
import { slots, minute, day, google, iso } from "../server/calendar.mjs";
import { bookings } from "../server/bookings.mjs";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { website, proxyConfig } from "../server/http.mjs";

const now = Date.parse("2026-12-16T08:00Z"),
  start = Date.parse("2026-12-16T14:30Z");
const form = {
  type: "company",
  project: "existing",
  lang: "en",
  name: "Test",
  email: "person@example.org",
  company: "Test",
  website: "https://example.org",
  goal: "Process",
  start,
};
function setup(t, options = {}) {
  const messages = [],
    events = new Map(),
    busy = [];
  const calendar = {
    declined: async () => false,
    busy: async () => busy.slice(),
    insert: async (e) => events.set(e.id, e),
    remove: async (id) => events.delete(id),
    mail: async (...a) => messages.push(a),
  };
  let time = now;
  const service = bookings({
    file: ":memory:",
    captcha: { sitekey: "test", verify: async () => true },
    calendar,
    origin: "https://example.org",
    clock: () => time,
    ...options,
  });
  t.after(() => service.close());
  const call = (action, body = {}) =>
    service.request(action, { captcha: crypto.randomUUID(), ...body }, "local");
  const code = async (data = form) => {
    const { id } = await call("code", data);
    return { id, code: messages.at(-1)[2].slice(0, 6) };
  };
  return {
    call,
    code,
    calendar,
    events,
    messages,
    busy,
    service,
    advance: (ms) => (time += ms),
  };
}
test("Both daily times, weekends, lead time and horizon", () => {
  const list = slots(now, []);
  assert.equal(list.length, 28);
  assert.deepEqual(list.slice(0, 2), [start, start + 120 * minute]);
  assert.ok(list.includes(start + 4 * day));
  assert.ok(!slots(start - 239 * minute, []).includes(start));
  assert.ok(slots(start - 240 * minute, []).includes(start));
  assert.ok(list.every((v) => v <= now + 14 * day));
});
test("Cyprus DST on spring and autumn transitions", () => {
  for (const [date, expected] of [
    ["2026-03-29", "13:30"],
    ["2026-10-25", "14:30"],
  ])
    assert.equal(
      iso(slots(Date.parse(date), [])[0]),
      date + "T" + expected + ":00.000Z",
    );
});
test("Any overlap with 110 minutes excludes slot, touching boundaries allowed", () => {
  for (const offset of [-30, -1, 0, 19, 20, 79])
    assert.ok(
      !slots(now, [
        [start + offset * minute, start + (offset + 1) * minute],
      ]).includes(start),
    );
  assert.ok(
    slots(now, [
      [now, start - 30 * minute],
      [start + 80 * minute, start + 100 * minute],
    ]).includes(start),
  );
});
for (const type of ["company", "developer"])
  test(type + " verifies, books, moves, reminds and cancels", async (t) => {
    const { call, code, events, advance, service, messages } = setup(t);
    const credentials = await code({
      ...form,
      type,
      lang: type === "company" ? "en" : "de",
      callLanguage: type === "company" ? "de" : "en",
    });
    assert.equal(events.size, 0);
    const result = await call("confirm", credentials);
    await assert.rejects(call("confirm", credentials), { http: 410 });
    const [before, after, meeting] = events.values();
    assert.equal(events.size, 3);
    assert.equal(before.start.dateTime, iso(start - 30 * minute));
    assert.equal(after.end.dateTime, iso(start + 80 * minute));
    for (const e of [before, after]) {
      assert.equal(e.visibility, "private");
      assert.equal(e.transparency, "opaque");
      assert.ok(!e.attendees);
    }
    const note =
      type === "company" ? "Gespräch auf Deutsch" : "Call in English";
    assert.ok(meeting.description.startsWith(note));
    const path = type === "company" ? "/de/book/" : "/book/";
    const prefix = "https://example.org" + path + "#";
    assert.ok(meeting.description.includes(prefix + result.secret));
    assert.ok(!JSON.stringify([before, after]).includes(result.secret));
    await service.maintain();
    assert.equal(
      messages.length,
      1,
      "Only the verification code is sent through transactional mail at booking",
    );
    assert.equal(
      (
        await call("info", {
          secret: meeting.description.split(prefix)[1].split('"')[0],
        })
      ).type,
      type,
    );
    assert.equal(meeting.attendees[0].email, form.email);
    assert.equal(
      meeting.conferenceData.createRequest.conferenceSolutionKey.type,
      "hangoutsMeet",
    );
    assert.ok(!JSON.stringify(meeting.attendees).includes(result.secret));
    const moved = await call("move", {
      secret: result.secret,
      start: start + day,
    });
    assert.equal(events.size, 3);
    assert.equal(
      (await call("info", moved)).callLanguage,
      type === "company" ? "de" : "en",
    );
    assert.ok(
      [...events.values()]
        .find((e) => e.attendees)
        .description.startsWith(note),
    );
    await assert.rejects(call("info", result), { http: 404 });
    advance(8 * 60 * minute);
    const replacement = [...events.values()].find((e) => e.attendees);
    assert.ok(replacement.description.includes(prefix + moved.secret));
    assert.equal((await call("info", moved)).project, "existing");
    assert.ok(
      replacement.description.includes(
        type === "company"
          ? "Bestehende Software übernehmen"
          : "existing client project",
      ),
    );
    assert.ok(!replacement.description.includes(result.secret));
    const count = messages.length;
    assert.equal(count, 1);
    await service.maintain();
    await service.maintain();
    assert.equal(messages.length, count + 1);
    advance(22 * 60 * minute);
    await service.maintain();
    assert.equal(messages.length, count + 2);
    assert.ok(messages.at(-1)[2].includes(note));
    await call("cancel", moved);
    assert.equal(events.size, 0);
  });
test("Concurrent audiences compete for one slot", async (t) => {
  const { call, code, events } = setup(t);
  const a = await code(),
    b = await code({ ...form, type: "developer" });
  const attempts = await Promise.allSettled([
    call("confirm", a),
    call("confirm", b),
  ]);
  assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(attempts.find((r) => r.status === "rejected").reason.http, 409);
  assert.equal(events.size, 3);
});
test("Rechecks when someone adds a meeting while verifying", async (t) => {
  const { call, code, busy, events } = setup(t);
  const auth = await code();
  busy.push([start + 45 * minute, start + 60 * minute]);
  await assert.rejects(call("confirm", auth), { http: 409 });
  assert.equal(events.size, 0);
});
test("Failed invite rolls back both blocks and keeps original booking", async (t) => {
  const { call, code, events, calendar } = setup(t);
  const original = await call("confirm", await code());
  const ids = [...events.keys()],
    insert = calendar.insert;
  calendar.insert = (e) => {
    if (e.attendees) throw Error("invite failure");
    return insert(e);
  };
  await assert.rejects(
    call("move", { secret: original.secret, start: start + day }),
  );
  assert.deepEqual([...events.keys()], ids);
});
test("Invalid fields, wrong code, expiry and rate limits", async (t) => {
  const { code, call, advance } = setup(t);
  for (const bad of [
    { goal: "" },
    { callLanguage: "fr" },
    { project: "" },
    { project: "constructor" },
    { type: "constructor" },
    { website: "javascript:0" },
    { email: "a@example.org\nb@example.org" },
  ])
    await assert.rejects(code({ ...form, ...bad }), { http: 400 });
  const auth = await code();
  for (let n = 0; n < 5; n++)
    await assert.rejects(call("confirm", { ...auth, code: "000000" }), {
      http: n === 4 ? 410 : 403,
    });
  await assert.rejects(call("confirm", auth), { http: 410 });
  const second = await code();
  advance(11 * minute);
  await assert.rejects(call("confirm", second), { http: 410 });
  await code();
  await assert.rejects(code(), { http: 429 });
});
test("Calendar error is never treated as an empty calendar", async () => {
  const api = google({ CALENDAR_OWNER: "x" }, async (url) =>
    Response.json(
      url.endsWith("/token")
        ? { access_token: "test", expires_in: 3600 }
        : { calendars: { x: { errors: [{}], busy: [] } } },
    ),
  );
  await assert.rejects(api.busy(now));
});
test("HTTP returns only times and enforces origin", async (t) => {
  const { service } = setup(t);
  const root = mkdtempSync(join(tmpdir(), "booking-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const srv = website(service, "https://example.org", null, root);
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  t.after(() => srv.close());
  const query = (origin) =>
    fetch("http://127.0.0.1:" + srv.address().port + "/api/slots", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: "{}",
    });
  assert.equal((await query("https://other.example")).status, 403);
  assert.deepEqual(await (await query("https://example.org")).json(), {
    slots: slots(now, []),
  });
});
test("A failed cleanup keeps the slot reserved until a retry succeeds", async (t) => {
  const { call, code, events, service, calendar } = setup(t);
  const record = await call("confirm", await code());
  const original = calendar.remove;
  calendar.remove = async () => {
    throw Error("offline");
  };
  await assert.rejects(call("cancel", record));
  assert.ok(!(await call("slots")).slots.includes(start));
  calendar.remove = original;
  await service.maintain();
  assert.equal(events.size, 0);
  assert.ok((await call("slots")).slots.includes(start));
});
test("A guessed management link cannot move or cancel a booking", async (t) => {
  const { call, code, events } = setup(t);
  const result = await call("confirm", await code());
  for (const action of ["info", "move", "cancel"]) {
    await assert.rejects(
      call(action, { secret: "0".repeat(40), start: start + day }),
      { http: 404 },
    );
  }
  assert.equal(events.size, 3);
  assert.equal((await call("info", result)).start, start);
});
test("Google adapter requests Meet and sends updates only for guest events", async (t) => {
  const { call, code, events } = setup(t);
  await call("confirm", await code());
  const requests = [];
  const api = google(
    { CALENDAR_OWNER: "host@example.org" },
    async (url, options) => {
      if (url.endsWith("/token"))
        return Response.json({ access_token: "mock", expires_in: 3600 });
      requests.push([new URL(url), options.method]);
      return Response.json({});
    },
  );
  for (const event of events.values()) {
    await api.insert(event);
    await api.remove(event.id);
  }
  assert.deepEqual(
    requests.map(([url]) => url.searchParams.get("sendUpdates")),
    ["none", "none", "none", "none", "all", "all"],
  );
  assert.equal(requests[4][0].searchParams.get("conferenceDataVersion"), "1");
});

test("Bookings without a separate language use the form language", async (t) => {
  const { call, code, events } = setup(t);
  const result = await call("confirm", await code());
  assert.equal((await call("info", result)).callLanguage, "en");
  assert.ok(
    [...events.values()]
      .find((e) => e.attendees)
      .description.startsWith("Call in English"),
  );
});

for (const lang of ["en", "de"])
  for (const type of ["company", "developer"]) {
    test(
      lang +
        " " +
        type +
        " invitation has a safe, specific agenda and no second message",
      async (t) => {
        const { call, code, events, service, messages } = setup(t);
        await call(
          "confirm",
          await code({ ...form, lang, type, goal: 'A <b>test</b> & "quotes"' }),
        );
        const { description } = Array.from(events.values()).find(
          (e) => e.attendees,
        );
        assert.equal(description.match(/• /g).length, 3);
        assert.ok(
          description.includes(
            type === "company"
              ? lang === "en"
                ? "hosting accounts"
                : "Hosting-Konten"
              : lang === "en"
                ? "client project"
                : "Kundenprojekt",
          ),
        );
        assert.ok(
          description.includes(
            lang === "en"
              ? "Reschedule or cancel"
              : "Termin verschieben oder absagen",
          ),
        );
        assert.ok(
          description.includes(
            "A &lt;b&gt;test&lt;/b&gt; &amp; &quot;quotes&quot;",
          ),
        );
        assert.doesNotMatch(description, /docs.google.com|<b>/);
        await service.maintain();
        assert.equal(messages.length, 1);
      },
    );
  }

for (const type of ["company", "developer"])
  for (const project of ["existing", "new", "migration"])
    for (const callLanguage of ["en", "de"]) {
      test(
        [
          type,
          project,
          callLanguage,
          "selected language overrides page for agenda, link and reminders",
        ].join(" "),
        async (t) => {
          const { call, code, events, advance, service, messages } = setup(t);
          const de = callLanguage === "de";
          const lang = de ? "en" : "de";
          const credentials = await code({
            ...form,
            type,
            project,
            lang,
            callLanguage,
            start: start + day,
          });
          assert.equal(
            messages[0][1],
            de ? "Progwise verification code" : "Progwise – Bestätigungscode",
          );
          const record = await call("confirm", credentials);
          const meeting = [...events.values()].find((e) => e.attendees);
          const migration = [
            "Migration to a new technology stack",
            "Migration auf einen neuen Technologie-Stack",
          ];
          const headings = {
            company: {
              migration,
              existing: [
                "Taking over existing software",
                "Bestehende Software übernehmen",
              ],
              new: [
                "Starting a new software project",
                "Ein neues Softwareprojekt starten",
              ],
            },
            developer: {
              migration,
              existing: [
                "Introducing the process in an existing client project",
                "Den Prozess in einem bestehenden Kundenprojekt einführen",
              ],
              new: [
                "Setting up a new client project",
                "Ein neues Kundenprojekt aufsetzen",
              ],
            },
          };
          assert.ok(
            meeting.description.includes(headings[type][project][Number(de)]),
          );
          assert.ok(
            meeting.summary.includes(
              de
                ? type === "company"
                  ? "Unternehmen"
                  : "Entwickler"
                : type === "company"
                  ? "companies"
                  : "developers",
            ),
          );
          const url =
            "https://example.org" +
            (de ? "/de/book/" : "/book/") +
            "#" +
            record.secret;
          assert.ok(meeting.description.includes(url));
          assert.ok(
            meeting.description.includes(
              de ? "Termin verschieben oder absagen" : "Reschedule or cancel",
            ),
          );
          assert.equal((await call("info", record)).project, project);
          advance(8 * 60 * minute);
          await service.maintain();
          assert.equal(messages.length, 2);
          assert.equal(
            messages[1][1],
            de
              ? "Progwise – Terminerinnerung"
              : "Progwise – Appointment reminder",
          );
          assert.ok(messages[1][2].includes(url));
        },
      );
    }

for (const type of ["company", "developer"]) {
  test(
    type + " checks every five minutes and releases a declined booking",
    async (t) => {
      const { call, code, events, calendar, service, advance, messages } =
        setup(t);
      const { secret } = await call("confirm", await code({ ...form, type }));
      const meeting = [...events.values()].find((event) => event.attendees);
      const reads = [];
      calendar.declined = async (id, email) => {
        reads.push([id, email]);
        return reads.length > 1;
      };
      await service.maintain();
      for (let i = 1; i < 5; i++) {
        advance(minute);
        await service.maintain();
      }
      assert.deepEqual(reads, [[meeting.id, form.email]]);
      assert.equal(events.size, 3);
      advance(minute);
      await service.maintain();
      assert.equal(reads.length, 2);
      assert.equal(events.size, 0);
      assert.ok((await call("slots")).slots.includes(start));
      await assert.rejects(call("info", { secret }), { http: 404 });
      advance(5.5 * 60 * minute);
      await service.maintain();
      assert.equal(messages.length, 1);
      assert.equal(reads.length, 2);
    },
  );
}

test("Only the booked guest's explicit decline counts", async () => {
  const guest = { email: form.email.toUpperCase() };
  const event = {
    status: "confirmed",
    attendees: [
      guest,
      { email: "other@example.org", responseStatus: "declined" },
      { email: form.email, organizer: true, responseStatus: "declined" },
    ],
  };
  const client = google({ CALENDAR_OWNER: "owner" }, async (url) =>
    Response.json(
      url.includes("oauth2")
        ? { access_token: "token", expires_in: 3600 }
        : event,
    ),
  );
  for (const status of [
    "accepted",
    "tentative",
    "needsAction",
    undefined,
    "declined",
  ]) {
    guest.responseStatus = status;
    assert.equal(
      await client.declined("event", form.email),
      status === "declined",
    );
  }
  event.status = "cancelled";
  assert.equal(await client.declined("event", form.email), false);
});

test("An RSVP read failure defers reminders and retries before sending", async (t) => {
  const { call, code, calendar, events, messages, advance, service } = setup(t);
  await call("confirm", await code());
  advance(5.5 * 60 * minute);
  calendar.declined = async () => {
    throw Error("Unavailable");
  };
  await service.maintain();
  assert.equal(events.size, 3);
  assert.equal(messages.length, 1);
  calendar.declined = async () => true;
  advance(5 * minute);
  await service.maintain();
  assert.equal(events.size, 0);
  assert.equal(messages.length, 1);
});

test("Verification limits each recipient per quarter hour and per day, without global lockout", async (t) => {
  const { code, advance, service } = setup(t);
  for (let group = 0; group < 2; group++) {
    for (let i = 0; i < 3; i++) await code();
    await assert.rejects(code(), { http: 429 });
    advance(16 * minute);
  }
  await assert.rejects(code(), { http: 429 });
  for (let i = 0; i < 61; i++)
    await service.request(
      "code",
      {
        ...form,
        captcha: crypto.randomUUID(),
        email: "test" + i + "@example.org",
      },
      "ip" + i,
    );
  advance(day);
  await code({ ...form, start: start + 2 * day });
});
test("Verification throttles distinct addresses from a single client", async (t) => {
  const { code } = setup(t);
  const send = (i) => code({ ...form, email: "test" + i + "@example.org" });
  for (let i = 0; i < 12; i++) await send(i);
  await assert.rejects(send(12), { http: 429 });
});
test("Proxy identity is required on HTTPS and only that peer can forward addresses", async (t) => {
  const origin = "https://example.org";
  assert.throws(() => proxyConfig(origin, {}));
  assert.throws(() =>
    proxyConfig(origin, { TRUST_PROXY: "1", TRUSTED_PROXY_IP: "*" }),
  );
  const proxy = proxyConfig(origin, {
    TRUST_PROXY: "1",
    TRUSTED_PROXY_IP: "127.0.0.1",
  });
  const root = mkdtempSync(join(tmpdir(), "booking-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const service = { request: (_, __, ip) => ({ ip }) };
  for (const peer of [proxy, null, "192.0.2.3"]) {
    const srv = website(service, origin, peer, root);
    await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
    t.after(() => srv.close());
    const query = (ip) =>
      fetch("http://127.0.0.1:" + srv.address().port + "/api/slots", {
        method: "POST",
        headers: {
          origin,
          "content-type": "application/json",
          "x-real-ip": ip,
        },
        body: "{}",
      });
    const res = await query("192.0.2.1");
    if (peer === proxy) {
      assert.equal((await res.json()).ip, "192.0.2.1");
      assert.equal((await query("invalid")).status, 403);
    } else if (peer) assert.equal(res.status, 403);
    else assert.equal((await res.json()).ip, "127.0.0.1");
  }
});

test("Reschedule and cancellation check the retired time and its original private link", async (t) => {
  const { calendar, call, code } = setup(t);
  const checks = [];
  calendar.removeCopies = async (item) => checks.push(item);
  const booking = await call("confirm", await code());
  const moved = await call("move", {
    secret: booking.secret,
    start: start + day,
  });
  await call("cancel", moved);
  assert.deepEqual(
    checks.map((c) => [c.start, c.link]),
    [booking, moved].map((b) => [
      b.start,
      "https://example.org/book/#" + b.secret,
    ]),
  );
});

test("Remove only exact guestless calendar copies, including later pages, with a version check", async () => {
  const link = "https://example.org/de/book/#" + "b".repeat(40);
  const title = "Progwise | Softwareberatung für Unternehmen";
  const copy = {
    id: "_" + "a".repeat(58),
    etag: '"v1"',
    summary: title,
    description: '<a href="' + link + '">Termin</a>',
    status: "confirmed",
    eventType: "default",
    organizer: { self: true },
    start: { dateTime: iso(start) },
    end: { dateTime: iso(start + 20 * minute) },
  };
  const removed = [];
  let conflict = false;
  const adapter = google(
    { CALENDAR_OWNER: "host@example.org" },
    async (url, opts) => {
      if (url.endsWith("/token"))
        return Response.json({ access_token: "test", expires_in: 3600 });
      assert.ok(!url.includes(link.split("#")[1]));
      if (opts.method === "DELETE") {
        assert.equal(opts.headers["If-Match"], copy.etag);
        removed.push(url);
        return new Response(null, { status: conflict ? 412 : 204 });
      }
      if (new URL(url).searchParams.has("pageToken"))
        return Response.json({ items: [copy] });
      const changes = [
        { description: "other" },
        { summary: "other" },
        { organizer: { self: false } },
        { attendees: [{}] },
        { attendeesOmitted: true },
        { recurringEventId: "series" },
        { eventType: "focusTime" },
        { etag: null },
        { start: { dateTime: iso(start + minute) } },
        { end: { dateTime: iso(start + minute) } },
        { id: "other" },
      ];
      return Response.json({
        items: changes.map((diff) => ({ ...copy, ...diff })),
        nextPageToken: "next",
      });
    },
  );
  await adapter.removeCopies({ start, title, link });
  assert.equal(removed.length, 1);
  assert.ok(removed[0].endsWith("/" + copy.id + "?sendUpdates=none"));
  conflict = true;
  await assert.rejects(adapter.removeCopies({ start, title, link }), {
    status: 412,
  });
});

test("Only current gateway tasks can forward client IPs after Swarm rescheduling", async (t) => {
  const origin = "https://example.org";
  const config = { TRUST_PROXY: "1", TRUSTED_PROXY: "tasks.gateway" };
  for (const extra of [
    { TRUSTED_PROXY: "tasks.other" },
    { TRUSTED_PROXY_IP: "127.0.0.1" },
  ])
    assert.throws(() => proxyConfig(origin, { ...config, ...extra }));
  let addresses = ["192.0.2.2"];
  const proxy = proxyConfig(origin, config, async (name) => {
    assert.equal(name, "tasks.gateway");
    if (!addresses) throw Error("DNS unavailable");
    return addresses;
  });
  const root = mkdtempSync(join(tmpdir(), "booking-test-"));
  const srv = website(
    { request: (_, __, ip) => ({ ip }) },
    origin,
    proxy,
    root,
  );
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    srv.close();
    rmSync(root, { recursive: true, force: true });
  });
  const query = () =>
    fetch("http://127.0.0.1:" + srv.address().port + "/api/slots", {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
        "x-real-ip": "192.0.2.1",
      },
      body: "{}",
    });
  assert.equal((await query()).status, 403);
  addresses = ["192.0.2.2", "127.0.0.1"];
  assert.equal((await (await query()).json()).ip, "192.0.2.1");
  addresses = ["192.0.2.3"];
  assert.equal((await query()).status, 403);
  addresses = null;
  assert.equal((await query()).status, 403);
});

function database(t) {
  const dir = mkdtempSync(join(tmpdir(), "booking-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "test.db");
  const db = new DatabaseSync(file);
  t.after(() => db.close());
  return { file, db };
}

test("An appointment booked through the retired chat stays in its host's calendar", async (t) => {
  const { file, db } = database(t);
  const inserted = [],
    removed = [];
  const colleague = {
    busy: async () => [],
    insert: async (event) => inserted.push(event.id),
    remove: async (id) => removed.push(id),
  };
  const { call, code, events, advance, service } = setup(t, {
    file,
    hosts: new Map([["sample", colleague]]),
  });
  const booked = await call(
    "confirm",
    await code({ ...form, start: start + 13 * day }),
  );
  const assign = (host) =>
    db
      .prepare("UPDATE bookings SET payload=json_set(payload,'$.host',?)")
      .run(host);
  const move = () =>
    call("move", { secret: booked.secret, start: start + 25 * day });
  // A missing host changes nothing. The visitor can retry with the same link.
  assign("unknown");
  advance(12 * day);
  await assert.rejects(move(), /Missing booking calendar/);
  await assert.rejects(call("cancel", booked), /Missing booking calendar/);
  await service.maintain();
  assert.equal((await call("info", booked)).start, start + 13 * day);
  // Each move opens a new 14-day window, so the host is needed beyond the first.
  assign("sample");
  const moved = await move();
  assert.equal(inserted.length, 3);
  assert.equal(events.size, 3, "Nothing moves into the organizer's calendar");
  advance(4 * day);
  await call("cancel", moved);
  assert.deepEqual(removed.slice(3).sort(), inserted.toSorted());
});

test("Links to the retired chat lead to the booking form for the same audience", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "booking-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const srv = website({}, "https://example.org", null, root);
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  t.after(() => srv.close());
  const get = (path) =>
    fetch("http://127.0.0.1:" + srv.address().port + path, {
      redirect: "manual",
    });
  // The empty fragment stops browsers from carrying the chat token along.
  for (const [path, destination] of [
    ["/project/?type=developer", "/book/?type=developer#"],
    ["/de/project/?type=developer", "/de/book/?type=developer#"],
    ["/project/?type=company", "/book/#"],
    ["/de/project", "/de/book/#"],
    ["/project/?type=other&next=//example.com", "/book/#"],
  ]) {
    const response = await get(path);
    assert.equal(response.status, 302, path);
    assert.equal(response.headers.get("location"), destination, path);
  }
  assert.equal((await get("/projects/")).status, 404);
});

test("Startup deletes the contacts and conversations the retired chat stored", (t) => {
  const { file, db } = database(t);
  const stored = () =>
    db
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((row) => row.name);
  const retired = ["contacts", "consultation_focus", "conversations"];
  for (const table of retired) {
    db.exec(`CREATE TABLE ${table}(email TEXT)`);
    db.prepare(`INSERT INTO ${table} VALUES(?)`).run(form.email);
  }
  setup(t, { file });
  assert.deepEqual(
    stored().filter((name) => retired.includes(name)),
    [],
  );
  assert.ok(stored().includes("bookings"));
});
