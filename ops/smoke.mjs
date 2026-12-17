// Run with node --input-type=module inside the private production task.
import assert from "node:assert/strict";
const base = "http://127.0.0.1:8080";
for (const path of [
  "/",
  "/de/",
  "/book/",
  "/de/book/",
  "/project/",
  "/de/project/",
]) {
  assert.equal((await fetch(base + path)).status, 200, path);
}
const post = (action, origin = "https://www.progwise.net") =>
  fetch(base + "/api/" + action, {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
      "x-real-ip": "192.0.2.1",
    },
    body: "{}",
  });
assert.equal((await post("advisor", "https://invalid.example")).status, 403);
assert.equal((await (await post("advisor")).json()).enabled, true);
const slots = await (await post("slots")).json();
assert.ok(Array.isArray(slots.slots));
console.log(
  "Six pages OK, cross-origin rejected, advisor enabled, Calendar slots:",
  slots.slots.length,
);
