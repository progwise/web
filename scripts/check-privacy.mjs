import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const pages = readdirSync("dist", { recursive: true }).filter((p) =>
  p.endsWith("index.html"),
);
for (const path of pages) {
  const page = readFileSync("dist/" + path, "utf8");
  const de = path.startsWith("de/");
  const notice = de ? "/de/datenschutz/" : "/privacy/";
  const legal = de ? "/de/impressum/" : "/legal-notice/";
  const footer = page.match(/<footer\b[^>]*>(.*?)<\/footer>/s)?.[1];
  for (const link of [notice, legal]) {
    assert.ok(
      footer?.includes('href="' + link + '"'),
      path + " footer missing " + link,
    );
    assert.ok(pages.includes(link.slice(1) + "index.html"));
  }
  assert.doesNotMatch(page, /fonts\.(googleapis|gstatic)\.com/);
  if (path.endsWith("book/index.html")) {
    const form = page.match(/<form id="choose".*?<\/form>/s)?.[0];
    assert.ok(
      form?.includes('href="' + notice + '"') && form.includes('name="skipAI"'),
    );
  }
  if (path === notice.slice(1) + "index.html") {
    assert.ok(
      page.includes('href="' + (de ? "/privacy/" : "/de/datenschutz/") + '"'),
    );
    for (const term of [
      "Turnstile",
      "OpenAI",
      "Mailjet",
      "Umami",
      "commissioner@dataprotection.gov.cy",
      "info@progwise.net",
    ])
      assert.ok(page.includes(term), path + " missing " + term);
  }
}
console.log("Verified privacy and legal links on", pages.length, "pages");
