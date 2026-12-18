import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mailBudget } from "../server/mail-budget.mjs";
import { turnstile } from "../server/turnstile.mjs";
import { mailjet } from "../server/mailjet.mjs";
import { bookings } from "../server/bookings.mjs";
import { slots } from "../server/calendar.mjs";

const config = {
  ORIGIN: "https://example.org",
  TURNSTILE_SITE_KEY: "public",
  TURNSTILE_SECRET_KEY: "server-only",
};
const now = Date.parse("2026-12-16T08:00Z");
const visitor = {
  type: "company",
  lang: "en",
  name: "Test",
  company: "Test",
  email: "test@example.org",
  website: config.ORIGIN,
  goal: "Software",
  project: "new",
  start: slots(now, [])[0],
};

test("Live booking requires real Turnstile keys", () => {
  for (const settings of [
    { ORIGIN: config.ORIGIN },
    { ...config, TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA" },
    { ...config, TURNSTILE_SITE_KEY: "1x00000000000000000000AA" },
  ])
    assert.throws(() => turnstile(settings), /Turnstile/);
});

test("A code requires a valid single-use token for this site and action", async (t) => {
  const mail = [],
    requests = [];
  const captcha = turnstile(config, async (url, opts) => {
    requests.push([url, opts.body.get("secret")]);
    const token = opts.body.get("response");
    if (token === "offline") throw Error("offline");
    if (token === "bad") return new Response("bad");
    return Response.json({
      success: !["expired", "invalid"].includes(token),
      hostname: token === "wrong-site" ? "other.example" : "example.org",
      action: token === "wrong-action" ? "other" : "code",
    });
  });
  const service = bookings({
    captcha,
    file: ":memory:",
    origin: config.ORIGIN,
    clock: () => now,
    calendar: {
      mail: async (...args) => mail.push(args),
      busy: async () => [],
    },
  });
  t.after(() => service.close());
  const send = (token) =>
    service.request("code", { ...visitor, captcha: token }, "local");
  assert.deepEqual(await service.request("captcha", {}, "local"), {
    sitekey: "public",
  });
  for (const token of [
    undefined,
    "",
    42,
    "a".repeat(2049),
    "invalid",
    "expired",
    "wrong-action",
    "wrong-site",
    "offline",
    "bad",
  ])
    await assert.rejects(send(token), { http: 422 });
  assert.equal(mail.length, 0);
  const results = await Promise.allSettled([send("valid"), send("valid")]);
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(results.find((x) => x.status === "rejected").reason.http, 422);
  assert.equal(mail.length, 1);
  assert.deepEqual(requests[0], [
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
    "server-only",
  ]);
});

test("Daily capacity survives restart, reserves 20 follow-ups and resets at midnight UTC", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mail-budget-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let now = Date.parse("2026-12-16T23:59:59Z");
  const file = join(dir, "test.db");
  const first = new DatabaseSync(file);
  const spend = mailBudget(first, () => now);
  for (let i = 0; i < 80; i++) spend(true);
  first.close();
  const second = new DatabaseSync(file);
  t.after(() => second.close());
  const claim = mailBudget(second, () => now);
  assert.throws(() => claim(true), { http: 429 });
  for (let i = 0; i < 20; i++) claim(false);
  assert.throws(() => claim(false), { http: 429 });
  now += 1000;
  claim(true);
  assert.throws(() => mailBudget(second, () => now, 1, 1));
});

test("Verification codes leave daily capacity for appointment reminders", async (t) => {
  let time = now;
  const mail = [];
  const service = bookings({
    captcha: { sitekey: "test", verify: async () => true },
    file: ":memory:",
    origin: config.ORIGIN,
    clock: () => time,
    dailyMailLimit: 3,
    mailReserve: 1,
    calendar: {
      mail: async (...args) => mail.push(args),
      busy: async () => [],
      insert: async () => {},
      declined: async () => false,
    },
  });
  t.after(() => service.close());
  const send = (email) =>
    service.request(
      "code",
      { ...visitor, email, captcha: crypto.randomUUID() },
      "local",
    );
  const { id } = await send("first@example.org");
  await send("second@example.org");
  await assert.rejects(send("third@example.org"), { http: 429 });
  const code = mail[0][2].slice(0, 6);
  await service.request("confirm", { id, code }, "local");
  time = visitor.start - 45 * 60000;
  await service.maintain();
  assert.equal(mail.length, 3);
  assert.equal(mail[2][1], "Progwise – Appointment reminder");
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
