/** @param {string | undefined} href @param {URL | undefined} site */
export function linkAttributes(href, site) {
  if (!href || !site) return {};
  const url = new URL(href, site);
  return /^https?:$/.test(url.protocol) && url.origin !== site.origin
    ? { target: "_blank", rel: "noopener" }
    : {};
}
