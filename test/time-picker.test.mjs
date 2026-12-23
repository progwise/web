import test from "node:test";
import assert from "node:assert/strict";
import { availableDays } from "../src/components/time-picker.mjs";

test("Available days skip gaps and group times by the visitor's calendar day", () => {
  const a = Date.parse("2026-03-28T23:30Z");
  const b = Date.parse("2026-03-29T01:30Z");
  const c = Date.parse("2026-04-04T10:00Z");
  assert.deepEqual(availableDays([c, b, a], "Europe/Berlin"), [[a, b], [c]]);
  assert.deepEqual(availableDays([c, b, a], "UTC"), [[a], [b], [c]]);
  assert.deepEqual(availableDays([], "UTC"), []);
});
