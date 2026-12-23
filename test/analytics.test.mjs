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
