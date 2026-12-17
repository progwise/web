// Match the call to action in the email and the instruction shown after sending.
export function emailAction(lang, resume) {
  if (lang === "de")
    return resume ? "Gespräch fortsetzen" : "Gespräch vorbereiten";
  return resume ? "Resume conversation" : "Prepare for your call";
}

// Stable keys keep saved answers portable across call languages.
export const questions = {
  layout: [
    "Wie ist der Code organisiert?|How is the code organised?",
    {
      single:
        "Ein Repository für eine Anwendung|One repository for one application",
      mono: "Monorepo (mehrere Projekte)|Monorepo (multiple projects)",
      multi: "Mehrere Repositories|Multiple repositories",
      none: "Kein Repository|No repository",
    },
  ],
  visibility: [
    "Wer kann den Code sehen?|Who can see the code?",
    {
      private: "Privat|Private",
      public: "Öffentlich|Public",
      mixed: "Teils öffentlich|Mixed",
    },
  ],
  host: [
    "Wo liegt das Repository?|Where is the repository hosted?",
    {
      forgejo: "Forgejo",
      github: "GitHub",
      gitlab: "GitLab",
      bitbucket: "Bitbucket",
      azure: "Azure DevOps",
      self: "Selbst gehostet|Self-hosted",
      other: "Anderer Anbieter|Other provider",
    },
  ],
  owner: [
    "Wer verwaltet die Zugänge?|Who controls repository access?",
    {
      team: "Unser Team|Our team",
      client: "Auftraggeber|Client",
      supplier: "Dienstleister|Supplier",
      shared: "Gemeinsam|Shared",
    },
  ],
  deployment: [
    "Wie gehen Änderungen live?|How do changes go live?",
    {
      manual: "Manuell|Manually",
      auto: "Automatisch per Pipeline|Automatic pipeline",
      approval: "Pipeline mit Freigabe|Pipeline with approval",
      mixed: "Teils manuell|Partly manual",
      offline: "Noch nicht live|Not live yet",
      other: "Anders|Other",
    },
  ],
};
export const periods = [7, 30, 365];
export function relevant(key, info) {
  if (["visibility", "host", "owner"].includes(key))
    return info.layout !== "none";
  if (key.startsWith("days")) return info.deployment !== "offline";
  return true;
}
export function normalizeInfo(values, reject) {
  const info = {};
  if (values === undefined) return info;
  if (!values || typeof values !== "object" || Array.isArray(values))
    return reject();
  for (const [key, [, options]] of Object.entries(questions)) {
    const value = values[key];
    if (!value || !relevant(key, values)) continue;
    if (
      typeof value !== "string" ||
      (value !== "unknown" && !Object.hasOwn(options, value))
    )
      return reject();
    info[key] = value;
  }
  let previous = 0;
  for (const days of periods) {
    const key = "days" + days,
      value = values[key];
    if (!relevant(key, values) || value === undefined || value === "") continue;
    if (
      typeof value !== "string" ||
      !/^\d{1,7}$/.test(value) ||
      Number(value) < previous
    )
      return reject();
    previous = Number(value);
    info[key] = String(previous);
  }
  return info;
}
export function describeInfo(info, lang) {
  if (!info) return "";
  const de = lang === "de";
  const t = (s) => s.split("|")[de ? 0 : 1] ?? s;
  const labels = de
    ? ["Code", "Sichtbarkeit", "Hosting", "Zugänge", "Bereitstellung"]
    : ["Code", "Visibility", "Hosting", "Access", "Deployment"];
  const lines = Object.entries(questions).flatMap(([key, [, options]], i) =>
    info[key]
      ? [labels[i] + " · " + t(options[info[key]] ?? "Unbekannt|Unknown")]
      : [],
  );
  const counts = periods
    .filter((d) => info["days" + d] !== undefined)
    .map((d) => d + (de ? " Tage" : " days") + " – " + info["days" + d]);
  if (counts.length)
    lines.push(
      (de ? "Live-Updates" : "Production releases") + " · " + counts.join(", "),
    );
  return lines.join("\n");
}
