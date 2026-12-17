import test from "node:test";
import assert from "node:assert/strict";
import { tabSession } from "../src/components/tab-session.mjs";
const state = {
  session: "a".repeat(40),
  expires: Date.now() + 60000,
  token: "",
  draft: "Python, Go",
  turns: [{ question: "Stage?", answer: "Existing" }],
  reply: { question: "Stack?", stackInput: true },
  info: { host: "gitlab" },
};
test("Reload keeps the conversation and draft isolated by language, audience and resume link", () => {
  const data = new Map();
  const storage = () => ({
    setItem: (k, v) => data.set(k, v),
    getItem: (k) => data.get(k) ?? null,
    removeItem: (k) => data.delete(k),
  });
  const open = () => tabSession("en", "company", storage);
  open().save(state);
  assert.deepEqual(open().load(), state);
  assert.equal(tabSession("en", "developer", storage).load(), null);
  assert.equal(tabSession("de", "company", storage).load(), null);
  assert.equal(open().load("b".repeat(64)), null);
  open().clear();
  assert.equal(open().load(), null);
  open().save({ ...state, expires: Date.now() - 1 });
  assert.equal(open().load(), null);
  assert.equal(data.size, 0);
});
test("Storage failures leave in-memory chat available", () => {
  const tab = tabSession("de", "company", () => {
    throw Error("disabled");
  });
  tab.save(state);
  assert.equal(tab.load(), null);
  tab.clear();
});
test("A repeated email link can restore only its own unexpired tab session", () => {
  const values = new Map();
  const storage = () => ({
    setItem: (k, v) => values.set(k, v),
    getItem: (k) => values.get(k) ?? null,
    removeItem: (k) => values.delete(k),
  });
  const tab = tabSession("de", "company", storage);
  const id = "b".repeat(40);
  tab.save({ ...state, verifiedRequest: id });
  assert.equal(tab.loadRequest(id).session, state.session);
  assert.equal(tab.loadRequest("c".repeat(40)), null);
  assert.equal(tabSession("en", "company", storage).loadRequest(id), null);
  tab.save({ ...state, verifiedRequest: id, expires: Date.now() - 1 });
  assert.equal(tab.loadRequest(id), null);
});
