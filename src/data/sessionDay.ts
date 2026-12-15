// Match the YYYY-MM-DD values in sessions.ts in the workshop time zone.
export function sessionDay(now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(now);
}
