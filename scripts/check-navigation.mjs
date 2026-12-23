import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { bookingActions } from "../server/booking-context.mjs";

const pairs = [
  ["", "de/", "home"],
  ["wordpress/", "de/wordpress/", "wp"],
  ["pforte/", "de/pforte/", "pforte"],
  ["software-or-tool/", "de/software-oder-tool/", "choice"],
  ["workshops/", "de/workshops/"],
  ["privacy/", "de/datenschutz/"],
  ["legal-notice/", "de/impressum/"],
];
if (existsSync("dist/book/index.html")) pairs.push(["book/", "de/book/"]);
for (const [en, de, source] of pairs) {
  for (const lang of ["en", "de"]) {
    const german = lang === "de";
    const path = german ? de : en;
    const html = readFileSync("dist/" + path + "index.html", "utf8");
    const header = html.match(
      /<header class="site-header">.*?<\/header>/s,
    )?.[0];
    assert.ok(header, path);
    assert.equal(html.match(/id="language"/g)?.length, 1, path);
    assert.ok(header.includes('href="/' + (german ? en : de) + '"'), path);
    for (const pair of pairs.slice(0, 5)) {
      assert.ok(header.includes('href="/' + pair[Number(german)] + '"'), path);
    }
    assert.ok(
      header.includes('href="https://verq.dev" target="_blank" rel="noopener"'),
    );
    const solution = source && source !== "home";
    assert.equal(header.includes("current-section"), !!solution, path);
    assert.equal(
      header.match(/class="solution-check"/g)?.length ?? 0,
      solution ? 1 : 0,
      path,
    );
    if (solution) {
      const current = header.match(
        /<a href="([^"]+)" aria-current="page">\s*([^<]+?)\s*<svg class="solution-check"/,
      );
      assert.equal(current?.[1], "/" + path, path);
      const caption = html.match(
        /<span class="solution-label"[^>]*>([^<]+)<\/span>\s*<h1/,
      );
      assert.equal(caption?.[1], current[2], path);
    } else {
      assert.doesNotMatch(html, /class="solution-label"/);
    }
    if (source) {
      const id = source + "-header";
      assert.ok(header.includes("source=" + id), path);
      assert.ok(header.includes(bookingActions[id][lang]), path);
      assert.match(header, /data-booking/);
    }
    if (en === "book/") assert.doesNotMatch(header, /data-booking/);
    if (en === "workshops/")
      assert.match(header, /https:\/\/luma.com\/progwise/);
  }
}
console.log("Verified navigation across", pairs.length * 2, "pages");
