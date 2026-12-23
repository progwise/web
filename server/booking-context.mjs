import { assess } from "./choice.mjs";

export const sources = {
  "home-header": "Startseite · Kopfzeile",
  "wp-header": "WordPress · Kopfzeile",
  "pforte-header": "Pforte · Kopfzeile",
  "choice-header": "Software oder Tool · Kopfzeile",
  "home-top": "Startseite · Kostenlos Potenzial prüfen (oben)",
  "home-company": "Startseite · Kostenlos Potenzial prüfen (unten)",
  "home-developer": "Startseite · Termin für Entwickler und Agenturen",
  "wp-result": "WordPress · Ergebnis der Demo",
  "wp-demo": "WordPress · Vergleich im Lemoni Café",
  "wp-intro": "WordPress · Website selbst pflegen",
  "wp-cost": "WordPress · Lohnt sich der Wechsel?",
  "wp-footer": "WordPress · Seitenende",
  "pforte-result": "Pforte · Ergebnis der Demo",
  "pforte-top": "Pforte · Erstgespräch oben",
  "pforte-footer": "Pforte · Seitenende",
  "choice-top": "Software oder Tool · Erstgespräch oben",
  "choice-result": "Software oder Tool · Ergebnis besprechen",
  "choice-footer": "Software oder Tool · Seitenende",
};
const websiteCheck = { de: "Meine Website kostenlos prüfen lassen", en: "Get a free website review" };
export const bookingActions = {
  "home-header": { de: "Gespräch buchen", en: "Let’s talk" },
  "wp-header": { de: "Website prüfen lassen", en: "Get a website review" },
  "pforte-header": { de: "Ticket besprechen", en: "Discuss a ticket" },
  "choice-header": { de: "Idee besprechen", en: "Discuss an idea" },
  "wp-demo": websiteCheck,
  "wp-result": websiteCheck,
  "wp-intro": { de: "Möglichkeiten für meine Website besprechen", en: "Discuss options for my website" },
  "wp-cost": { de: "Prüfen, ob sich der Wechsel lohnt", en: "See if switching is worth it" },
  "wp-footer": websiteCheck,
  "pforte-result": { de: "Mein Ticket kostenlos besprechen", en: "Discuss my ticket for free" },
  "pforte-top": { de: "Mein Ticket kostenlos besprechen", en: "Discuss my ticket for free" },
  "pforte-footer": { de: "Meine Wunschfunktion besprechen", en: "Discuss my feature request" },
  "choice-top": { de: "Meine Idee kostenlos prüfen lassen", en: "Get free feedback on my idea" },
  "choice-result": { de: "Ergebnis kostenlos besprechen", en: "Discuss my result for free" },
  "choice-footer": { de: "Unnötige Entwicklungskosten vermeiden", en: "Avoid unnecessary development costs" },
};
export function isWebsiteCheck(source) {
  return source === "wp-header" || bookingActions[source] === websiteCheck;
}

const options = [
  {
    internal: "Team oder Partner",
    managed: "Persönliche Kundenbetreuung",
    serve: "Digitaler Dienst",
  },
  {
    dialog: "KI-Dialog",
    report: "Fertiger Bericht",
    guided: "Geführte Oberfläche",
  },
  {
    existing: "Bestehende Rechte reichen",
    restricted: "Eigene Zugriffsregeln",
  },
  { minor: "Fehler korrigierbar", serious: "Erhebliches Verlustrisiko" },
  {
    document: "Dokumentation und Ergebniskontrolle",
    audit: "Versionierung, Tests und Reviews",
  },
];
const examples = {
  shop: "Webshop",
  shopReview: "Webshop mit Reviews",
  agency: "Marketingagentur",
  partners: "Partner-App",
};
const outcomes = {
  tool: "KI-Tool",
  repo: "KI-Tool mit Repository",
  build: "Eigene Anwendung prüfen",
};

// Only fixed choice codes may cross the page boundary. Ignore malformed campaign links.
/** @returns {{ source?: string, check?: string }} */
export function bookingContext(source, check) {
  if (typeof source !== "string" || !Object.hasOwn(sources, source)) return {};
  const result = { source };
  if (
    !source.startsWith("choice-") ||
    typeof check !== "string" ||
    check.length > 120
  )
    return result;
  const [example, ...answers] = check.split(".");
  if (example !== "own" && !Object.hasOwn(examples, example)) return result;
  if (
    !answers.length ||
    !answers.every((a, i) => options[i] && Object.hasOwn(options[i], a))
  )
    return result;
  return { source, check };
}

export function describeSource(data) {
  const { source } = bookingContext(data.source, data.check);
  return source
    ? [sources[source], bookingActions[source]?.[data.lang === "en" ? "en" : "de"]]
        .filter(Boolean).join(" · ")
    : data.fromConversation
      ? "Direkteinstieg · Projektgespräch"
      : "Direkteinstieg · Terminformular";
}

export function describeCheck(data) {
  const { check } = bookingContext(data.source, data.check);
  if (!check) return "";
  const [example, ...answers] = check.split(".");
  const labels = [
    "Einsatz",
    "Arbeitsweise",
    "Zugriff",
    "Fehlerrisiko",
    "Qualitätssicherung",
  ];
  const lines = [
    example === "own"
      ? "Eigene Angaben im Check"
      : "Beispiel im Check (keine Kundenaussage) · " + examples[example],
    answers.length === options.length
      ? "Empfehlung · " + outcomes[assess(answers).outcome]
      : "Noch nicht abgeschlossen",
    ...answers.map((value, i) => labels[i] + " · " + options[i][value]),
  ];
  return lines.join("\n");
}

export function describeContext(data) {
  return [describeSource(data), describeCheck(data)].filter(Boolean).join("\n");
}

export function entryContext(search, hash) {
  return bookingContext(
    new URLSearchParams(search).get("source"),
    hash.startsWith("#check=") ? hash.slice(7) : "",
  );
}

export function position(value, reject) {
  if (value === undefined || value === "") return "";
  if (
    typeof value !== "string" ||
    value.length > 120 ||
    /[\x00-\x1f\x7f]/.test(value)
  )
    reject();
  return value.trim();
}
