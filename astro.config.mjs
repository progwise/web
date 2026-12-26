// @ts-check
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import { visit } from "unist-util-visit";
import { linkAttributes } from "./src/components/linkAttributes.mjs";

const site = new URL("https://www.progwise.net");

// Astro parses raw HTML later, so external <a> tags in Markdown need explicit target="_blank" and rel="noopener".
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

// Pages marked noindex stay out of the sitemap.
const noindex = new Set(["/book/", "/de/book/", "/de/vertrieb/"]);

export default defineConfig({
  site: site.href,
  integrations: [
    sitemap({ filter: (page) => !noindex.has(new URL(page).pathname) }),
  ],
  markdown: { rehypePlugins: [externalMarkdownLinks] },
});
