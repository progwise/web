import test from "node:test";
import assert from "node:assert/strict";
import { demoPlayer } from "../src/components/demoPlayer.mjs";

test("one visible run, paused time excluded, final frame held until replay", () => {
  let observe, visibility, frame;
  globalThis.IntersectionObserver = class {
    constructor(callback, options) {
      assert.equal(options.threshold, 0.5);
      observe = callback;
    }
    observe() {}
  };
  globalThis.document = { hidden: false, addEventListener(_, cb) { visibility = cb; } };
  globalThis.requestAnimationFrame = cb => { frame = cb; return 1; };
  globalThis.cancelAnimationFrame = () => { frame = null; };
  const toggle = { dataset: { done: "Done" } }, progress = {}, replay = {};
  const elements = { "[data-play]": toggle, ".replay": replay, progress };
  const frames = [];
  const reduced = { matches: false, addEventListener() {} };
  const options = { panels: [1,2], controls: { querySelector: key => elements[key] },
    duration: 100, render: time => frames.push(time), reduced };
  demoPlayer(options);
  const show = (target, intersectionRatio) => observe([{target, intersectionRatio}]);
  show(1, 0.49);
  assert.equal(frame, null);
  show(2, 0.5);
  frame(0); frame(16); frame(32); frame(40);
  assert.deepEqual(frames, [0, 40]);
  show(2, 0);
  assert.equal(frame, null);
  show(1, 1);
  frame(1000); frame(1040);
  document.hidden = true;
  visibility();
  assert.equal(frame, null);
  document.hidden = false;
  visibility();
  frame(2000); frame(2040);
  assert.deepEqual(frames, [0,40,80,100]);
  assert.equal(progress.value, 1);
  assert.equal(toggle.textContent, "Done");
  show(1,0); show(1,1);
  assert.equal(frame, null);
  replay.onclick();
  assert.equal(progress.value, 0);
  assert.ok(frame);
  toggle.onclick();
  show(1,0); show(1,1);
  assert.equal(frame, null);
  reduced.matches = true;
  demoPlayer(options);
  show(1,1);
  assert.equal(frame, null);
  toggle.onclick();
  assert.ok(frame);
});
