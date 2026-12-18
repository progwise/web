// @ts-check
import { defineConfig } from "astro/config";

// https://astro.build/config
export default defineConfig({
  site: "https://www.progwise.net",
  // Links to the retired project chat lead to the booking page.
  redirects:
    process.env.PUBLIC_DIRECT_BOOKING === "true"
      ? { "/project": "/book/", "/de/project": "/de/book/" }
      : {},
});
