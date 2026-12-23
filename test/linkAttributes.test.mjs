import test from "node:test";
import assert from "node:assert/strict";
import { linkAttributes } from "../src/components/linkAttributes.mjs";

const site = new URL("https://www.progwise.net");

test("external web links open a new tab without opener access", () => {
  for (const href of ["https://calendar.app.google/example", "//luma.com/progwise", "http://example.org"]) {
    assert.deepEqual(linkAttributes(href, site), { target: "_blank", rel: "noopener" });
  }
});

test("internal booking, fragments and non-web links keep default navigation", () => {
  for (const href of ["/de/project/?type=company", "#sessions", "https://www.progwise.net/de/", "mailto:hello@example.org", "tel:123", undefined]) {
    assert.deepEqual(linkAttributes(href, site), {});
  }
});
