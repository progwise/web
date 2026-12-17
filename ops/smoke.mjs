// Default to the public edge. Use --loopback only before enabling gateway trust.
import assert from "node:assert/strict";
const loopback = process.argv.includes("--loopback");
const base = loopback ? "http://127.0.0.1:8080" : "https://www.progwise.net";
for (const path of [
  "/",
  "/de/",
  "/book/",
  "/de/book/",
  "/project/",
  "/de/project/",
  "/workshops/",
]) {
  const page = await fetch(base + path, {
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(page.status, 200, path);
  await page.body?.cancel();
}
const post = (action, origin = "https://www.progwise.net") =>
  fetch(base + "/api/" + action, {
    redirect: "error",
    signal: AbortSignal.timeout(20000),
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
      ...(loopback ? { "x-real-ip": "192.0.2.1" } : {}),
    },
    body: "{}",
  });
assert.equal((await post("advisor", "https://invalid.example")).status, 403);
assert.equal((await (await post("advisor")).json()).enabled, true);
const slots = await (await post("slots")).json();
assert.ok(Array.isArray(slots.slots));
console.log(
  "Seven pages OK, cross-origin rejected, advisor enabled, Calendar slots:",
  slots.slots.length,
);
