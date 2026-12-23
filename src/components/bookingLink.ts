/// <reference types="astro/client" />
import { sources } from "../../server/booking-context.mjs";

export function bookingLink(lang: "de" | "en", source: keyof typeof sources) {
  const local = import.meta.env.PUBLIC_DIRECT_BOOKING === "true";
  const type = source === "home-developer" ? "developer" : "company";
  const base = local ? "" : "https://www.progwise.net";
  return (
    base +
    (lang === "de" ? "/de/" : "/") +
    "book/?type=" +
    type +
    "&source=" +
    source
  );
}
