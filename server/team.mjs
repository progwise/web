// Stable ids are stored with bookings. Keep retired profiles for existing events.
export function team(primary, extra = []) {
  const members = [
    {
      id: "michael",
      name: "Michael Vogt",
      business: 4,
      technical: 5,
      calendar: primary,
    },
    ...extra,
  ];
  if (!members.some((p) => p.id === "patricia"))
    members.push({
      id: "patricia",
      name: "Patricia",
      business: 5,
      technical: 1,
      active: false,
    });
  const byId = new Map();
  for (const person of members) {
    if (
      !/^[a-z][a-z0-9-]{0,40}$/.test(person.id) ||
      !person.name?.trim() ||
      (person.active !== false && !person.calendar) ||
      byId.has(person.id) ||
      ![person.business, person.technical].every(
        (n) => Number.isInteger(n) && n >= 0 && n <= 5,
      )
    )
      throw Error("Invalid booking profile");
    byId.set(person.id, person);
  }
  return {
    calendar(id = "michael") {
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
      const ranked = members
        .filter((p) => internal || p.active !== false)
        .sort((a, b) => score(b) - score(a));
      const { id, name } = ranked[0];
      return { id, name };
    },
  };
}
