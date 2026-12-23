import { test } from "node:test";
import assert from "node:assert/strict";
import { contactMemory } from "../src/components/contact-memory.mjs";

const contact = {
  name: "Anna Beispiel",
  company: "Café",
  position: "CEO",
  email: "anna@example.org",
};
function setup() {
  let raw = null;
  const memory = contactMemory(() => ({
    setItem(_, value) {
      raw = value;
    },
    getItem() {
      return raw;
    },
    removeItem() {
      raw = null;
    },
  }));
  return { memory, read: () => raw, replace: (value) => (raw = value) };
}

test("booking memory keeps only the four contact fields and can be cleared", () => {
  const { memory, read } = setup();
  assert.equal(memory.read(), null);
  memory.save({
    ...contact,
    website: "https://example.org",
    goal: "private",
    code: "123456",
    source: "wp-demo",
  });
  assert.deepEqual(memory.read(), contact);
  assert.deepEqual(Object.keys(JSON.parse(read())).sort(), [
    "contact",
    "expires",
  ]);
  memory.clear();
  assert.equal(read(), null);
});

test("saved contact expires after 30 days and invalid data is discarded", () => {
  const { memory, read, replace } = setup();
  const now = Date.now();
  memory.save(contact);
  const state = JSON.parse(read());
  assert.ok(
    state.expires >= now + 30 * 86400000 &&
      state.expires <= Date.now() + 30 * 86400000,
  );
  for (const raw of [
    JSON.stringify({ ...state, expires: now }),
    "invalid",
    JSON.stringify({ ...state, contact: {} }),
  ]) {
    replace(raw);
    assert.equal(memory.read(), null);
    assert.equal(read(), null);
  }
});

test("blocking storage does not prevent booking", () => {
  const memory = contactMemory(() => {
    throw Error("blocked");
  });
  memory.save(contact);
  assert.equal(memory.read(), null);
  assert.equal(memory.clear(), false);
});
