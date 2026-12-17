import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { waitForLinkFocus } from "../src/components/link-focus.mjs";

for (const first of ["focus", "visibilitychange"]) {
  test(
    "Email link waits for both conditions, first event " + first,
    async () => {
      const view = new EventTarget();
      const page = Object.assign(new EventTarget(), {
        defaultView: view,
        visibilityState: "hidden",
        hasFocus: () => focused,
      });
      let focused = false;
      let calls = 0;
      const ready = waitForLinkFocus(page).then(() => calls++);
      function change(event) {
        if (event === "focus") focused = true;
        else page.visibilityState = "visible";
        (event === "focus" ? view : page).dispatchEvent(new Event(event));
      }
      change(first);
      await new Promise(setImmediate);
      view.dispatchEvent(new Event("pageshow"));
      await new Promise(setImmediate);
      assert.equal(calls, 0);
      change(first === "focus" ? "visibilitychange" : "focus");
      await ready;
      change("focus");
      assert.equal(calls, 1);
      assert.equal(getEventListeners(view, "focus").length, 0);
      assert.equal(getEventListeners(view, "pageshow").length, 0);
      assert.equal(getEventListeners(page, "visibilitychange").length, 0);
    },
  );
}
test("A visible, focused email link needs no further interaction", async () => {
  await waitForLinkFocus({ visibilityState: "visible", hasFocus: () => true });
});
