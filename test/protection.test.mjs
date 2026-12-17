import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mailBudget } from "../server/mail-budget.mjs";
import { turnstile } from "../server/turnstile.mjs";
import { bookings } from "../server/bookings.mjs";
import { slots } from "../server/calendar.mjs";

const config = {
  ORIGIN: "https://example.org",
  TURNSTILE_SITE_KEY: "public",
  TURNSTILE_SECRET_KEY: "server-only",
};

test("Live booking requires real Turnstile keys", () => {
  for (const settings of [
    { ORIGIN: config.ORIGIN },
    { ...config, TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA" },
    { ...config, TURNSTILE_SITE_KEY: "1x00000000000000000000AA" },
  ])
    assert.throws(() => turnstile(settings), /Turnstile/);
});

for (const action of ["code", "project-code"]) {
  test(
    action + " requires a valid single-use token for this site and action",
    async (t) => {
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
          action: token === "wrong-action" ? "other" : action,
        });
      });
      const now = Date.parse("2026-12-16T08:00Z");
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
        service.request(
          action,
          {
            type: "company",
            lang: "de",
            name: "Test",
            company: "Test",
            email: "test@example.org",
            kind: "contact",
            website: config.ORIGIN,
            goal: "Software",
            project: "new",
            start: slots(now, [])[0],
            captcha: token,
          },
          "local",
        );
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
      assert.equal(
        results.find((x) => x.status === "rejected").reason.http,
        422,
      );
      assert.equal(mail.length, 1);
      assert.deepEqual(requests[0], [
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
        "server-only",
      ]);
    },
  );
}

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
