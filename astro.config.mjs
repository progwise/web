// @ts-check
import { defineConfig } from "astro/config";
import { visit } from "unist-util-visit";
import { linkAttributes } from "./src/components/linkAttributes.mjs";

const site = new URL("https://www.progwise.net");

/** @returns {import("unified").Transformer<import("hast").Root>} */
function externalMarkdownLinks() {
  return (tree) => {
    visit(tree, "element", ({ tagName, properties }) => {
      if (tagName !== "a" || typeof properties.href !== "string") return;
      const { target, rel } = linkAttributes(properties.href, site);
      if (!target || !rel) return;

      properties.target = target;
      const existing = Array.isArray(properties.rel)
        ? properties.rel
        : String(properties.rel ?? "").split(/\s+/).filter(Boolean);
      properties.rel = [...new Set([...existing, rel])];
    });
  };
}

export default defineConfig({
  site: site.href,
  markdown: { rehypePlugins: [externalMarkdownLinks] },
});
