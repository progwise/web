import test from "node:test";
import assert from "node:assert/strict";
import { analytics } from "../server/analytics.mjs";

test("Umami receives only fixed paths, approved sources and static headers", async () => {
  assert.equal(analytics(undefined), undefined);
  const hits = [];
  const stats = analytics("site", async (url, opts) => {
    hits.push({ url, opts });
    return { ok: true };
  });
  await stats.view("/de/wordpress/?email=private");
  await stats.view("/book/?source=wp-demo&token=private");
  await stats.view("/book/?source=private");
  await stats.view("/private/?source=home-top");
  await stats.view("/de/book/");
  await stats.confirmed("de", "private");
  assert.equal(hits.length, 3);
  assert.ok(!JSON.stringify(hits).includes("private"));
  for (const { url, opts } of hits) {
    assert.equal(url, "http://umami:3000/api/send");
    assert.deepEqual(Object.keys(opts.headers).sort(), [
      "Content-Type",
      "User-Agent",
    ]);
  }
  assert.deepEqual(
    hits.map(({ opts }) => JSON.parse(opts.body).payload.name),
    [undefined, "booking-open-wp-demo", "booking-confirmed-direct"],
  );
});

test("collector downtime does not reject the booking", async () => {
  const stats = analytics("site", async () => {
    throw Error("offline");
  });
  await stats.confirmed("en", "wp-demo");
});

test("booking clicks use approved button and landing path only", async () => {
  const hits = [];
  const stats = analytics("site", async (_, opts) => {
    hits.push(JSON.parse(opts.body).payload);
    return { ok: true };
  });
  await stats.click("choice-result", "de");
  await stats.click("home-top", "en");
  await stats.click("private", "de");
  await stats.click("wp-demo", "private");
  assert.deepEqual(
    hits.map((h) => [h.url, h.name]),
    [
      ["/de/software-oder-tool/", "booking-click-choice-result"],
      ["/", "booking-click-home-top"],
    ],
  );
});

test("field notes in both languages record a page view without query details", async () => {
  const events = [];
  const stats = analytics("site", async (_, opts) => {
    events.push(JSON.parse(opts.body).payload);
    return { ok: true };
  });
  const paths = [
    "/field-notes/the-missing-filter/",
    "/de/praxisnotizen/der-verschwundene-filter/",
  ];
  for (const path of paths) await stats.view(path + "?source=linkedin");
  assert.deepEqual(events.map(({ url, name }) => [url, name]), paths.map(path => [path, undefined]));
});
