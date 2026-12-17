import test from "node:test";
import assert from "node:assert/strict";

// Exercise the actual project entry point without contacting the booking service.
for (const lang of ["de", "en"]) {
  for (const type of ["developer", "company"]) {
    test(`Only the start button redeems a link: ${lang} ${type}`, async (t) => {
      const alternate = lang === "de" ? "/project/" : "/de/project/";
      const language = new URL(alternate, "https://example.org");
      const nodes = new Map([["language", language]]);
      const buttons = [];
      const texts = [];
      const fragment = "#start=" + "a".repeat(40) + "." + "b".repeat(40);
      const location = {
        search: "?type=" + type,
        hash: fragment,
        pathname: lang === "de" ? "/de/project/" : "/project/",
      };
      const requests = [];
      const page = Object.assign(new EventTarget(), {
        documentElement: { lang },
        getElementById(id) {
          if (!nodes.has(id))
            nodes.set(id, {
              querySelector: () => ({}),
              append(node) {
                texts.push(node.textContent);
              },
            });
          return nodes.get(id);
        },
        createElement(tag) {
          const node = {};
          if (tag === "button") buttons.push(node);
          return node;
        },
        querySelectorAll: () => buttons,
      });
      const globals = {
        document: page,
        location,
        window: new EventTarget(),
        history: {
          replaceState() {
            location.hash = "";
          },
        },
      };
      for (const [key, value] of Object.entries(globals)) {
        const original = Object.getOwnPropertyDescriptor(globalThis, key);
        Object.defineProperty(globalThis, key, { configurable: true, value });
        t.after(() =>
          original
            ? Object.defineProperty(globalThis, key, original)
            : delete globalThis[key],
        );
      }
      t.mock.method(globalThis, "fetch", (url, options) => {
        requests.push([url, JSON.parse(options.body)]);
        return new Promise(() => {});
      });
      await import(`../src/components/project.js?${lang}-${type}`);
      window.dispatchEvent(new Event("focus"));
      page.dispatchEvent(new Event("visibilitychange"));
      await new Promise(setImmediate);
      assert.equal(requests.length, 0);
      assert.equal(location.hash, fragment);
      assert.equal(
        language.href,
        "https://example.org" + alternate + location.search + fragment,
      );
      assert.equal(buttons.length, 1);
      assert.equal(
        buttons[0].textContent,
        lang === "de" ? "Gespräch beginnen" : "Start conversation",
      );
      assert.match(
        texts.join(" "),
        type === "developer"
          ? /Kundenprojekt|client project/
          : /Software|software/,
      );
      // Skip-to-content navigation changes the hash while the welcome page stays open.
      if (type === "developer") location.hash = "#main";
      buttons[0].onclick();
      buttons[0].onclick();
      assert.equal(location.hash, "");
      assert.equal(language.hash, "");
      assert.equal(language.search, location.search);
      assert.equal(requests.length, 1);
      assert.equal(requests[0][0], "/api/confirm");
      assert.equal(requests[0][1].id, "a".repeat(40));
      assert.equal(requests[0][1].code, "b".repeat(40));
      assert.equal(requests[0][1].lang, lang);
      assert.equal(requests[0][1].type, type);
    });
  }
}
