const key = "progwise:booking-contact:v1";
const fields = ["name", "company", "position", "email"];
const lifetime = 30 * 24 * 60 * 60 * 1000;

export function contactMemory(storage = () => window.localStorage) {
  function clear() {
    try {
      storage().removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  function read() {
    try {
      const raw = storage().getItem(key);
      if (!raw) return null;
      const { expires, contact } = JSON.parse(raw);
      if (
        Number.isFinite(expires) &&
        expires > Date.now() &&
        fields.every((k) => typeof contact[k] === "string")
      )
        return contact;
    } catch {
      // Disabled storage and invalid entries must not block booking.
    }
    clear();
    return null;
  }

  function save(data) {
    const contact = Object.fromEntries(fields.map((k) => [k, data[k] ?? ""]));
    try {
      storage().setItem(
        key,
        JSON.stringify({ contact, expires: Date.now() + lifetime }),
      );
    } catch {
      // Allow the booking to continue when storage is unavailable.
    }
  }
  return { read, save, clear };
}

// Shared by the calendar form and the project conversation. Never authenticate
// with these values or replace details already supplied by an active session.
export function offerContactMemory(form, container) {
  const de = document.documentElement.lang === "de";
  const memory = contactMemory();
  const saved = memory.read();
  const inputs = fields.map((k) => form.elements.namedItem(k));
  const box = document.createElement("input");
  box.type = "checkbox";
  box.autocomplete = "off";
  const label = document.createElement("label");
  label.className = "remember-contact";
  label.append(
    box,
    de
      ? "Name, Unternehmen, Position und E-Mail für weitere Termine 30 Tage in diesem Browser merken"
      : "Remember my name, company, job title and email in this browser for 30 days for future bookings",
  );
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "link";
  remove.textContent = de
    ? "Gespeicherte Kontaktdaten löschen"
    : "Delete saved contact details";
  remove.hidden = !saved;
  container.append(label, remove);

  if (saved) {
    if (inputs.every((input) => !input.value)) {
      for (const input of inputs) input.value = saved[input.name];
    }
    const matches = () =>
      inputs.every((input) => input.value === saved[input.name]);
    box.checked = matches();
    // A different visitor using the same browser must opt in separately.
    for (const input of inputs)
      input.addEventListener(
        "input",
        () => {
          if (!matches()) box.checked = false;
        },
        { once: true },
      );
  }
  function forget() {
    if (!memory.clear()) {
      remove.textContent = de
        ? "Bitte löschen Sie die Website-Daten im Browser."
        : "Please clear site data in your browser.";
      return;
    }
    remove.hidden = true;
  }
  box.onchange = () => {
    if (!box.checked) forget();
  };
  remove.onclick = () => {
    box.checked = false;
    forget();
    for (const input of inputs) {
      if (input.value === saved[input.name]) input.value = "";
    }
    inputs[0].focus();
  };
  return (data) => {
    if (box.checked) memory.save(data);
  };
}
