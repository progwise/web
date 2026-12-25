import { sources } from "./booking-context.mjs";

export const landingPaths = {
  home: ["/", "/de/"],
  wp: ["/wordpress/", "/de/wordpress/"],
  pforte: ["/pforte/", "/de/pforte/"],
  choice: ["/software-or-tool/", "/de/software-oder-tool/"],
};
const pages = new Set([
  ...Object.values(landingPaths).flat(),
  "/workshops/",
  "/de/workshops/",
  "/field-notes/the-missing-filter/",
  "/de/praxisnotizen/der-verschwundene-filter/",
]);

function button(source) {
  return typeof source === "string" && Object.hasOwn(sources, source)
    ? source
    : undefined;
}

// Only aggregate counts are meaningful. Never forward browser headers or identifiers.
export function analytics(website, request = fetch) {
  if (!website) return;
  let pending = 0;
  async function send(url, name) {
    if (pending >= 16) return;
    pending++;
    try {
      const response = await request("http://umami:3000/api/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Progwise/1.0",
        },
        body: JSON.stringify({
          type: "event",
          payload: { website, hostname: "www.progwise.net", url, name },
        }),
        redirect: "error",
        signal: AbortSignal.timeout(2000),
      });
      await response.body?.cancel();
      if (!response.ok) throw Error();
    } catch {
      // Analytics must never interrupt a booking or log request data.
      console.warn("Umami event unavailable");
    } finally {
      pending--;
    }
  }
  return {
    click(source, lang) {
      if (!button(source) || !["de", "en"].includes(lang)) return;
      const paths = landingPaths[source.split("-")[0]];
      return send(paths[lang === "de" ? 1 : 0], "booking-click-" + source);
    },
    view(raw) {
      const [path, query] = raw.split("?", 2);
      const url = path.endsWith("/") ? path : path + "/";
      if (pages.has(url)) return send(url);
      if (url !== "/book/" && url !== "/de/book/") return;
      const source = button(new URLSearchParams(query).get("source"));
      if (source) return send(url, "booking-open-" + source);
    },
    confirmed(lang, source) {
      return send(
        lang === "de" ? "/de/book/" : "/book/",
        "booking-confirmed-" + (button(source) ?? "direct"),
      );
    },
  };
}
