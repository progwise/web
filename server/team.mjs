// Stable ids are stored with bookings. Keep retired profiles for existing events.
export function team(primary, extra = []) {
  const members = extra.length
    ? extra
    : [{ id: "primary", name: "Progwise", calendar: primary }];
  const primaryHost = members.find((p) => p.calendar === primary);
  if (!primaryHost || primaryHost.active === false)
    throw Error("Missing active primary host");
  const byId = new Map();
  for (const person of members) {
    if (
      !/^[a-z][a-z0-9-]{0,40}$/.test(person.id) ||
      !person.name?.trim() ||
      (person.active !== false && !person.calendar) ||
      byId.has(person.id) ||
      (members.length > 1 &&
        ![person.business, person.technical].every(
          (n) => Number.isInteger(n) && n >= 0 && n <= 5,
        ))
    )
      throw Error("Invalid booking profile");
    byId.set(person.id, person);
  }
  const active = members.filter((p) => p.active !== false);
  const presentation = !extra.length
    ? "generic"
    : active.length === 1
      ? "single"
      : "team";
  return {
    calendar(id = primaryHost.id) {
      if (!byId.get(id)?.calendar) throw Error("Missing booking calendar");
      return byId.get(id).calendar;
    },
    recommend(focus, internal = false) {
      const score = (p) =>
        focus === "business"
          ? p.business
          : focus === "technical"
            ? p.technical
            : Math.min(p.business, p.technical);
      const candidates = internal ? members : active;
      const { id, name } = candidates.reduce((best, person) =>
        score(person) > score(best) ? person : best,
      );
      return { id, name, presentation };
    },
  };
}
