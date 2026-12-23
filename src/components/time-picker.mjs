export function availableDays(slots, zone) {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: zone });
  const days = new Map();
  for (const slot of [...slots].sort((a, b) => a - b)) {
    const key = date.format(slot);
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(slot);
  }
  return [...days.values()];
}

export function timePicker(root, slots, { selected = 0, onPick = null } = {}) {
  const de = document.documentElement.lang === "de";
  const locale = de ? "de-DE" : "en-GB";
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const days = availableDays(slots, zone);
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const date = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
  });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" });
  const clock = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
  });
  function add(parent, tag, text = "") {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }
  root.replaceChildren();
  root.className = "time-picker";
  const group = add(root, "fieldset");
  if (!onPick)
    add(
      group,
      "legend",
      de ? "Wann passt es Ihnen?" : "What time works for you?",
    );
  const grid = add(group, "div");
  grid.className = "time-days";
  const controls = add(group, "div");
  controls.className = "time-controls";
  add(
    controls,
    "small",
    (de ? "Ihre Ortszeit · " : "Your local time · ") +
      zone.replaceAll("_", " "),
  );
  const more = add(
    controls,
    "button",
    de ? "Weitere Termine anzeigen" : "Show more times",
  );
  more.type = "button";
  const behavior = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "instant"
      : "smooth";
  const summary = add(root, "div");
  summary.className = "time-summary";
  summary.hidden = true;
  // Arrow keys move between radio options without closing the list.
  let navigating = false;
  group.addEventListener("keydown", (event) => {
    navigating = event.key.startsWith("Arrow");
    if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      event.target.click();
    }
  });
  group.addEventListener("pointerdown", () => {
    navigating = false;
  });
  function option(parent, value, text, description) {
    const label = add(parent, "label");
    const input = add(label, "input");
    input.type = "radio";
    input.name = "start";
    input.value = String(value);
    input.required = true;
    input.checked = value === selected;
    input.setAttribute("aria-label", description);
    input.addEventListener("click", () => {
      requestAnimationFrame(() => {
        if (!input.checked || !input.isConnected || navigating) return;
        const name = input.form?.querySelector('input[name="name"]');
        const target = summary.hidden ? name?.closest("fieldset") : summary;
        if (!target || target.hidden) return;
        if (target === summary) {
          group.hidden = true;
          summary.querySelector("button").focus({ preventScroll: true });
        }
        const bottom = (name ?? target).getBoundingClientRect().bottom;
        if (
          target.getBoundingClientRect().top >= 0 &&
          bottom <= window.innerHeight - 24
        )
          return;
        target.scrollIntoView({ block: "start", behavior: behavior() });
      });
    });
    add(label, "span", text);
    return input;
  }
  let index = 0;
  function showDays(count) {
    const first = index;
    for (const times of days.slice(index, index + count)) {
      const day = new Date(times[0]);
      const name =
        day.toDateString() === now.toDateString()
          ? de
            ? "Heute"
            : "Today"
          : day.toDateString() === tomorrow.toDateString()
            ? de
              ? "Morgen"
              : "Tomorrow"
            : weekday.format(day);
      const title = name + ", " + date.format(day);
      const card = add(grid, "div");
      add(card, "strong", title);
      for (const slot of times) {
        const text = clock.format(slot) + (de ? " Uhr" : "");
        const description = title + ", " + text;
        if (onPick) {
          const button = add(card, "button", text);
          button.type = "button";
          button.setAttribute("aria-label", description);
          button.onclick = () => onPick(slot);
        } else option(card, slot, text, description);
      }
      index++;
    }
    more.hidden = index >= days.length;
    if (first) grid.children[first]?.querySelector("input,button")?.focus();
  }
  showDays(
    Math.max(
      3,
      3 * Math.ceil((days.findIndex((day) => day.includes(selected)) + 1) / 3),
    ),
  );
  more.onclick = () => showDays(3);
  if (!onPick) {
    const when = add(summary, "time");
    when.setAttribute("aria-live", "polite");
    const change = add(summary, "button", de ? "Termin ändern" : "Change time");
    change.type = "button";
    change.onclick = () => {
      const current = grid.querySelector("input:checked");
      group.hidden = false;
      summary.hidden = true;
      current?.focus({ preventScroll: true });
      current?.scrollIntoView({ block: "center", behavior: behavior() });
    };
    const fullDate = new Intl.DateTimeFormat(locale, {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
    function updateSummary() {
      const current = grid.querySelector("input:checked");
      summary.hidden = !current;
      if (!current) return;
      const slot = Number(current.value);
      when.dateTime = new Date(slot).toISOString();
      when.textContent =
        fullDate.format(slot) +
        " · " +
        clock.format(slot) +
        (de ? "\u00a0Uhr" : "");
    }
    grid.addEventListener("click", updateSummary);
    group.addEventListener("change", updateSummary);
    updateSummary();
    group.hidden = !summary.hidden;
  }
}
