import { DatabaseSync } from "node:sqlite";
import { bookingWriter } from "../server/booking-writer.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { sources } from "../server/booking-context.mjs";
import {
  updatedNotes,
  meetingTitle,
  slots,
  minute,
  day,
  google,
  iso,
} from "../server/calendar.mjs";
import { bookings } from "../server/bookings.mjs";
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
function setup(t, advise, writeBooking, options = {}) {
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
    writeBooking,
    advise,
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

test("A one-time link works immediately during delivery and failed sends leave no usable request", async (t) => {
  const { calendar, call } = setup(t);
  let link;
  calendar.mail = async (to, subject, text, action) => {
    const [id, code] = new URL(action.url).hash.slice(9).split(".");
    link = { id, code, confirmByLink: true };
    const verified = await call("confirm", link);
    assert.equal(verified.start, start);
  };
  const request = { ...form, confirmByLink: true, zone: "Europe/Berlin" };
  await call("code", request);
  await assert.rejects(call("confirm", link), { http: 410 });
  calendar.mail = async (to, subject, text, action) => {
    const [id, code] = new URL(action.url).hash.slice(9).split(".");
    link = { id, code, confirmByLink: true };
    throw Error("offline");
  };
  await assert.rejects(
    call("code", { ...request, start: start + 120 * minute }),
    /offline/,
  );
  await assert.rejects(call("confirm", link), { http: 410 });
});

test("Reschedule and cancellation check the retired time and its original private link", async (t) => {
  const { calendar, call, code, events } = setup(t);
  const checks = [];
  calendar.removeCopies = async (item) => checks.push(item);
  const booking = await call("confirm", await code());
  const moved = await call("move", {
    secret: booking.secret,
    start: start + day,
  });
  const [before, after, meeting] = events.values();
  assert.equal(before.summary, form.company + " · Vorbereitung");
  assert.equal(after.summary, form.company + " · Nachbereitung");
  assert.equal(
    meeting.summary,
    form.company + " × Progwise | Software consultation for companies",
  );
  assert.doesNotMatch(before.description, /Ergebnis des Selbstchecks/);
  await call("cancel", moved);
  assert.deepEqual(
    checks.map((c) => c.title),
    [meeting.summary, meeting.summary],
  );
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

test("booking origin and contact details stay in both private events after a move", async (t) => {
  const { call, code, events } = setup(t);
  const credentials = await code({
    ...form,
    source: "wp-demo",
    lang: "de",
    email: "anna+check%20@example.org",
    position: "CEO <Sales>",
    check: "own.internal",
  });
  const result = await call("confirm", credentials);
  function verify() {
    const [before, after, meeting] = events.values();
    for (const value of [
      "WordPress · Vergleich im Lemoni Café",
      "Meine Website kostenlos prüfen lassen",
      "CEO &lt;Sales&gt;",
      form.name,
      form.company,
      "anna+check%20@example.org",
      form.website,
      form.goal,
    ])
      assert.ok(before.description.includes(value), value);
    assert.match(
      before.description,
      /<a href="https:\/\/example\.org\/"[^>]*>https:\/\/example\.org\/<\/a>/,
    );
    assert.doesNotMatch(before.description, /<Sales>|Eigene Angaben im Check/);
    assert.doesNotMatch(meeting.description, /CEO|Lemoni|wp-demo|mailto:/);
    assert.equal(before.attendees, undefined);
    for (const [event, suffix] of [
      [before, "Vorbereitung auf unser Gespräch"],
      [after, "Nächste Schritte"],
    ]) {
      const url = new URL(event.description.match(/href="(mailto:[^"]+)"/)[1]);
      assert.equal(
        decodeURIComponent(url.pathname),
        "anna+check%20@example.org",
      );
      assert.deepEqual(
        [...url.searchParams],
        [["subject", "Ihr kostenloser Website-Check – " + suffix]],
      );
    }
    assert.ok(
      after.description.endsWith(
        before.description.slice(before.description.indexOf("<b>Anlass</b>")),
      ),
    );
    assert.match(after.description, /• Ergebnis/);
    assert.doesNotMatch(meeting.description, /Checkliste/);
  }
  verify();
  await call("move", { secret: result.secret, start: start + 120 * minute });
  verify();
});

test("reject malformed job titles before issuing a code", async (t) => {
  const { code, messages } = setup(t);
  for (const position of ["CEO\nFake", "X".repeat(121), {}])
    await assert.rejects(code({ ...form, position }), { http: 400 });
  assert.equal(messages.length, 0);
});

test("every landing page button selects its topic in the chosen call language", () => {
  const topics = {
    wp: ["Moving off WordPress", "WordPress ablösen"],
    pforte: [
      "Improving your software with AI",
      "Eigene Software mit KI weiterentwickeln",
    ],
    choice: ["AI tool or custom software?", "KI-Tool oder eigene Software?"],
    home: ["Your software project", "Ihr Softwareprojekt"],
    "home-developer": [
      "Your development process with AI",
      "Ihr Entwicklungsprozess mit KI",
    ],
  };
  for (const source of Object.keys(sources)) {
    const expected = topics[source] ?? topics[source.split("-")[0]];
    for (const callLanguage of ["de", "en"]) {
      const de = callLanguage === "de";
      const title = meetingTitle({
        ...form,
        source,
        lang: de ? "en" : "de",
        callLanguage,
      });
      if (["wp-demo", "wp-result", "wp-footer", "wp-header"].includes(source)) {
        assert.equal(
          title,
          form.company +
            " × Progwise | " +
            (de ? "Kostenloser Website-Check" : "Free website review"),
        );
        continue;
      }
      assert.ok(
        title.startsWith(
          form.company + " × Progwise | " + expected[Number(de)],
        ),
        source,
      );
      assert.ok(
        title.endsWith(
          de ? " – Kostenloses Erstgespräch" : " – Free initial consultation",
        ),
      );
    }
  }
});

test("rescheduling, reminders and cancellation keep the landing page title", async (t) => {
  const { calendar, events, call, code, messages, service, advance } = setup(t);
  const titles = [];
  calendar.removeCopies = async ({ title }) => titles.push(title);
  const booked = await call(
    "confirm",
    await code({ ...form, source: "choice-result", callLanguage: "de" }),
  );
  const title =
    "Test × Progwise | KI-Tool oder eigene Software? – Kostenloses Erstgespräch";
  assert.equal([...events.values()][2].summary, title);
  const moved = await call("move", {
    secret: booked.secret,
    start: start + day,
  });
  assert.equal([...events.values()][2].summary, title);
  advance(8 * 60 * minute);
  await service.maintain();
  assert.ok(messages.at(-1)[2].includes(title));
  await call("cancel", moved);
  assert.deepEqual(titles, [title, title]);
});

test("guest invitation greets the customer, addresses the topic and ends with the private link", async (t) => {
  for (const [source, de, en] of [
    ["choice-result", "KI-Tools", "AI tools"],
    ["wp-demo", "WordPress", "WordPress"],
    ["pforte-top", "Änderung", "change"],
  ]) {
    for (const callLanguage of ["de", "en"]) {
      const { call, code, events } = setup(t);
      const { secret } = await call(
        "confirm",
        await code({
          ...form,
          source,
          callLanguage,
          name: "Anna <Beispiel>",
          goal: "A & B",
        }),
      );
      const { description } = [...events.values()][2];
      assert.ok(
        description.includes(
          (callLanguage === "de" ? "Hallo" : "Hello") +
            " Anna &lt;Beispiel&gt;,",
        ),
      );
      assert.ok(description.includes(callLanguage === "de" ? de : en));
      assert.ok(description.includes("A &amp; B"));
      assert.equal(description.split(secret).length, 2);
      assert.match(
        description,
        /<a href="[^"]+">(Termin verschieben oder absagen|Reschedule or cancel)<\/a>$/,
      );
      assert.doesNotMatch(
        description,
        /<Beispiel>|Ergebnis besprechen|Eigene Angaben im Check/,
      );
    }
  }
});

async function requestLink({ call, messages }, fields) {
  const { id } = await call("code", {
    ...fields,
    confirmByLink: true,
    zone: "Europe/Berlin",
  });
  const [, , text, action] = messages.at(-1);
  assert.ok(text.includes(action.url));
  const link = new URL(action.url);
  assert.equal(link.pathname, fields.lang === "de" ? "/de/book/" : "/book/");
  assert.ok(link.hash.startsWith("#confirm=" + id + "."));
  return { id, code: link.hash.split(".")[1], confirmByLink: true };
}
test("Quick booking confirms the selected time once, with the visitor's answer", async (t) => {
  const app = setup(t);
  const auth = await requestLink(app, {
    quick: true,
    source: "pforte-footer",
    type: "company",
    lang: "de",
    name: "Anna",
    company: "ABC",
    email: form.email,
    start,
    initialAnswer: "Benutzer filtern",
  });
  assert.equal(app.events.size, 0);
  const result = await app.call("confirm", auth);
  assert.equal(result.start, start);
  assert.equal(result.callLanguage, "de");
  assert.equal(app.events.size, 3);
  assert.match(
    [...app.events.values()].find((e) => e.attendees).description,
    /Benutzer filtern/,
  );
  await assert.rejects(app.call("confirm", auth), { http: 410 });
});
for (const status of [410, 409])
  test(
    "No booking for expired link or newly busy slot " + status,
    async (t) => {
      const app = setup(t);
      const auth = await requestLink(app, { ...form, source: "wp-demo" });
      if (status === 410) app.advance(11 * minute);
      else app.busy.push([start, start + minute]);
      await assert.rejects(app.call("confirm", auth), { http: status });
      assert.equal(app.events.size, 0);
    },
  );

test("Confirmation links use the appointment topic, local minutes and Michael’s signature", async (t) => {
  const app = setup(t);
  for (const [lang, source, topic, hello] of [
    ["de", "home-company", "Ihr nächster Schritt mit KI", "Hallo Anna,"],
    ["en", "wp-demo", "Your free website review", "Hi Anna,"],
  ]) {
    await requestLink(app, {
      ...form,
      lang,
      source,
      name: "Anna Test",
      goal: "Private details",
    });
    const [, subject, body] = app.messages.at(-1);
    assert.ok(subject.includes(topic));
    assert.ok(body.startsWith(hello));
    assert.match(body, /15:30(?!:)/);
    assert.match(body, /\nMichael Vogt\n/);
    assert.doesNotMatch(body, /Private details/);
  }
});
test("Preparation uses a confirmed booking topic without leaking the intake or booking another call", async (t) => {
  const inputs = [];
  const app = setup(t, async (input) => {
    inputs.push(input);
    return {
      question: "Was ist Ihr Ziel?",
      showSlots: true,
      brief: "internal",
    };
  });
  const auth = await requestLink(app, {
    ...form,
    lang: "de",
    name: "Anna Beispiel",
    source: "home-company",
    goal: "Private intake",
  });
  const body = {
    lang: "de",
    turns: [
      {
        question: "Was ist offen?",
        answer: "Eine Aufgabe bei person@example.org",
      },
    ],
  };
  await assert.rejects(app.call("prepare", { ...body, secret: auth.code }), {
    http: 404,
  });
  const result = await app.call("confirm", auth);
  assert.equal(result.firstName, "Anna");
  assert.equal(result.hasGoal, true);
  assert.equal(result.canPrepare, true);
  assert.equal(inputs.length, 0);
  const { secret } = result;
  const info = await app.call("info", { secret });
  assert.equal(info.source, "home-company");
  assert.equal(info.hostName, "Michael Vogt");
  assert.doesNotMatch(
    JSON.stringify(info),
    /Private intake|person@example.org|Beispiel/,
  );
  const reply = await app.call("prepare", { ...body, secret });
  assert.deepEqual(reply, { question: "Was ist Ihr Ziel?" });
  assert.equal(inputs[0].preparationTopic, "Ihr nächster Schritt mit KI");
  assert.doesNotMatch(
    JSON.stringify(inputs),
    /Private intake|person@example.org|Anna/,
  );
  assert.equal(app.events.size, 3);
  assert.equal(app.messages.length, 1);
  await app.call("cancel", { secret });
  await assert.rejects(app.call("prepare", { ...body, secret }), { http: 404 });
});

test("Only approved notes reach both private blocks, including after moving", async (t) => {
  const { call, code, calendar, events, messages } = setup(t);
  const { secret } = await call("confirm", await code());
  const [before, after, meeting] = events.values();
  const original = structuredClone(meeting);
  let writes = 0;
  calendar.shareNotes = async (id, time, old, value) => {
    assert.equal(id + "a", before.id);
    assert.equal(time, start);
    writes++;
    for (const event of [before, after])
      event.description = updatedNotes(event.description, old, value);
  };
  const save = (notes) => call("share-notes", { secret, notes });
  for (const notes of [" ", 42, "a".repeat(6001)])
    await assert.rejects(save(notes), { http: 400 });
  assert.equal(writes, 0);
  await save("Private draft");
  await save("Private draft");
  assert.equal(writes, 1);
  const notes = "Private <b>note</b> & review";
  await save(notes);
  assert.deepEqual(meeting, original);
  assert.match(
    after.description,
    /Private &lt;b&gt;note&lt;\/b&gt; &amp; review/,
  );
  assert.doesNotMatch(after.description, /Private draft/);
  assert.equal(messages.length, 1);
  const info = await call("info", { secret });
  assert.equal(info.notesShared, true);
  assert.ok(!JSON.stringify(info).includes("Private"));
  const moved = await call("move", { secret, start: start + 120 * minute });
  const [prep, follow, guest] = events.values();
  assert.match(
    prep.description,
    /Private &lt;b&gt;note&lt;\/b&gt; &amp; review/,
  );
  assert.doesNotMatch(prep.description, /Private draft/);
  assert.match(
    follow.description,
    /Private &lt;b&gt;note&lt;\/b&gt; &amp; review/,
  );
  assert.doesNotMatch(JSON.stringify(guest), /Private|Checkliste/);
  await assert.rejects(save("stale"), { http: 404 });
  await call("cancel", moved);
  await assert.rejects(call("share-notes", { ...moved, notes }), { http: 404 });
});

test("Google patches both private guestless events with If-Match, preserving personal edits", async () => {
  const event = {
    etag: '"v1"',
    status: "confirmed",
    visibility: "private",
    start: { dateTime: iso(start - 30 * minute) },
    end: { dateTime: iso(start) },
    description: "Eigene Notiz",
  };
  const follow = {
    ...event,
    start: { dateTime: iso(start + 20 * minute) },
    end: { dateTime: iso(start + 80 * minute) },
  };
  let failOnce = true;
  let writes = 0;
  const client = google({ CALENDAR_OWNER: "host" }, async (url, opts) => {
    if (url.includes("oauth2"))
      return Response.json({ access_token: "token", expires_in: 3600 });
    assert.match(url, /events\/123[ab](\?|$)/);
    const target = url.includes("123a") ? event : follow;
    if (opts.method === "GET") return Response.json(target);
    assert.equal(opts.method, "PATCH");
    assert.match(url, /sendUpdates=none/);
    assert.equal(opts.headers["If-Match"], event.etag);
    const patch = JSON.parse(opts.body);
    assert.deepEqual(Object.keys(patch), ["description"]);
    if (target === follow && failOnce) {
      failOnce = false;
      throw Error("offline");
    }
    Object.assign(target, patch);
    writes++;
    return Response.json(target);
  });
  const save = (old, value) => client.shareNotes("123", start, old, value);
  await assert.rejects(save(undefined, "Text"));
  await save(undefined, "Text");
  event.description += "\nNachtrag";
  await save("Text", "Text <neu>");
  await save("Text", "Text <neu>");
  assert.equal(writes, 4);
  assert.match(
    event.description,
    /^Eigene Notiz[\s\S]*Text &lt;neu&gt;[\s\S]*Nachtrag$/,
  );
  assert.equal(event.description.match(/Geteilte Gesprächsnotizen/g).length, 1);
  await save("Text <neu>", "Text");
  assert.doesNotMatch(event.description, /&lt;neu&gt;/);
  for (const heading of ["Ausgangssituation", "<b>Ausgangssituation</b>"]) {
    event.description =
      "Eigene Notiz\n<b>Geteilte Gesprächsnotizen</b>\n" +
      heading +
      "\nAlt\n<i>Ende der geteilten Notizen</i>\nNachtrag";
    follow.description = event.description;
    await save("Ausgangssituation\nAlt", "Ausgangssituation\nNeu");
    assert.equal(follow.description, event.description);
    assert.equal(
      event.description,
      "Eigene Notiz\n<b>Geteilte Gesprächsnotizen</b>\n\n<b>Ausgangssituation</b>\nNeu\nNachtrag",
    );
  }
  follow.attendees = [{ email: "other@example.org" }];
  await assert.rejects(save("Ausgangssituation\nNeu", "unsafe"));
  assert.equal(writes, 10);
});

test("Failed calendar write does not mark notes as shared", async (t) => {
  const { call, code, calendar } = setup(t);
  const { secret } = await call("confirm", await code());
  calendar.shareNotes = async () => {
    throw Error("unavailable");
  };
  await assert.rejects(call("share-notes", { secret, notes: "Anliegen" }));
  assert.equal((await call("info", { secret })).notesShared, false);
});

test("AI drafts do not update the calendar until a visitor shares the edited version", async (t) => {
  const app = setup(t, async (input) => {
    assert.equal(input.summarize, true);
    assert.doesNotMatch(JSON.stringify(input), /person@example.org/);
    return { summary: "Unapproved draft" };
  });
  const { secret } = await app.call("confirm", await app.code());
  const writes = [];
  app.calendar.shareNotes = async (id, start, previous, notes) =>
    writes.push(notes);
  const draft = await app.call("prepare", {
    secret,
    lang: "en",
    summarize: true,
    turns: [{ question: "What?", answer: "Invoices person@example.org" }],
  });
  assert.deepEqual(draft, { summary: "Unapproved draft" });
  assert.equal((await app.call("info", { secret })).notesShared, false);
  assert.equal(writes.length, 0);
  await app.call("share-notes", { secret, notes: "Edited version" });
  assert.deepEqual(writes, ["Edited version"]);
});

test("Only known summary headings are bold in private notes in either language", async () => {
  const { sharedNotes } = await import("../server/invitation.mjs");
  const { summarySections } = await import("../server/summary-sections.mjs");
  for (const heading of Object.values(summarySections).flat()) {
    const notes = heading + "\n" + heading + " im Text\n<b>HTML</b> & mehr";
    assert.ok(
      sharedNotes(notes).includes(
        "<b>" +
          heading +
          "</b>\n" +
          heading +
          " im Text\n&lt;b&gt;HTML&lt;/b&gt; &amp; mehr",
      ),
    );
    assert.ok(!sharedNotes(notes, false).includes("<b>" + heading + "</b>"));
  }
});

test("one minimal AI request supplies separate confirmation and invitation paragraphs across a move", async (t) => {
  const copy = {
    email: "Ich würde gerne über Ihre Eingangsrechnungen sprechen.",
    invitation:
      "Let’s examine how you match an invoice without an order number.",
  };
  const calls = [];
  const writer = bookingWriter("test", async (_, options) => {
    calls.push(JSON.parse(options.body));
    return Response.json({
      output: [
        { content: [{ type: "output_text", text: JSON.stringify(copy) }] },
      ],
    });
  });
  const app = setup(t, undefined, writer);
  const auth = await requestLink(app, {
    ...form,
    lang: "de",
    callLanguage: "en",
    source: "home-company",
    goal: "Eingangsrechnungen person@example.org https://example.org/test",
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].store, false);
  const input = JSON.parse(calls[0].input);
  assert.equal(input.emailLanguage, "de");
  assert.equal(input.invitationLanguage, "en");
  assert.match(input.goal, /Eingangsrechnungen/);
  assert.doesNotMatch(calls[0].input, /example.org|Test|secret/);
  const text = app.messages[0][2];
  assert.ok(text.includes(copy.email) && !text.includes(copy.invitation));
  const { secret } = await app.call("confirm", auth);
  function verify() {
    const [before, after, guest] = app.events.values();
    assert.ok(
      guest.description.includes(copy.invitation) &&
        !guest.description.includes(copy.email),
    );
    assert.match(guest.description, /Michael Vogt · Progwise/);
    assert.doesNotMatch(guest.description, /person@example.org/);
    for (const event of [before, after])
      assert.match(event.description, /Eingangsrechnungen person@example.org/);
  }
  verify();
  await app.call("move", { secret, start: start + 120 * minute });
  verify();
  assert.equal(calls.length, 1);
});
test("unavailable or unsafe model output preserves both templates", async (t) => {
  for (const output of [
    null,
    "Click https://example.com",
    "I guarantee 999 invoices.",
    "<b>unsafe</b>",
  ]) {
    const writer = bookingWriter("test", async () => {
      if (!output) throw Error("offline");
      return Response.json({
        output: [
          {
            content: [
              {
                type: "output_text",
                text: JSON.stringify({
                  email: output,
                  invitation: "Unexpected AI paragraph.",
                }),
              },
            ],
          },
        ],
      });
    });
    const app = setup(t, undefined, writer);
    const auth = await requestLink(app, {
      ...form,
      source: "home-company",
      lang: "de",
      goal: "Eingangsrechnungen",
    });
    assert.match(app.messages[0][2], /Gemeinsam schauen wir uns/);
    await app.call("confirm", auth);
    const guest = [...app.events.values()][2];
    assert.match(guest.description, /Eingangsrechnungen/);
    assert.doesNotMatch(guest.description, /Unexpected AI/);
  }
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
  const { call, code, events, advance, service } = setup(
    t,
    undefined,
    undefined,
    {
      file,
      hosts: new Map([["sample", colleague]]),
    },
  );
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
  setup(t, undefined, undefined, { file });
  assert.deepEqual(
    stored().filter((name) => retired.includes(name)),
    [],
  );
  assert.ok(stored().includes("bookings"));
});

test("direct booking works without AI and retired chat actions cannot start a conversation", async (t) => {
  const app = setup(t);
  for (const action of [
    "discuss",
    "project-code",
    "project-session",
    "project-book",
    "project-slots",
    "business",
    "prepare",
    "share-notes",
  ]) {
    await assert.rejects(app.call(action, {}), { http: 404 });
  }
  assert.equal(app.messages.length, 0);
  const auth = await requestLink(app, {
    ...form,
    lang: "de",
    source: "home-company",
    quick: true,
    initialAnswer: "",
  });
  const result = await app.call("confirm", auth);
  assert.equal(result.canPrepare, false);
  assert.equal(app.events.size, 3);
  assert.equal((await app.call("info", result)).canPrepare, false);
  assert.deepEqual(await app.call("prepare", result), { fallback: true });
  await app.call("cancel", result);
});

test("only a successful first reservation counts, without contact details", async (t) => {
  const counts = [];
  const { call, code } = setup(t, undefined, undefined, {
    stats: { confirmed: (...args) => counts.push(args) },
  });
  const credentials = await code({ ...form, source: "home-top", lang: "de" });
  assert.deepEqual(counts, []);
  const appointment = await call("confirm", credentials);
  await assert.rejects(call("confirm", credentials), { http: 410 });
  await call("move", { secret: appointment.secret, start: start + day });
  assert.deepEqual(counts, [["de", "home-top"]]);
});

test("standard messages bypass AI even when the booking has a goal", async (t) => {
  let calls = 0;
  const app = setup(t, undefined, async () => {
    calls++;
    return { email: "Generated email", invitation: "Generated invitation" };
  });
  const auth = await requestLink(app, { ...form, skipAI: "yes" });
  assert.equal((await app.call("confirm", auth)).start, start);
  assert.equal(calls, 0);
  assert.equal(app.events.size, 3);
});
