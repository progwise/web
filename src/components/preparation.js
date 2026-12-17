import {
  questions,
  periods,
  relevant,
  normalizeInfo,
} from "../../server/project-info.mjs";

export function projectFields(parent, values, t) {
  const box = document.createElement("details");
  box.className = "preparation";
  parent.append(box);
  const el = (tag, label, target = box) => {
    const node = document.createElement(tag);
    node.textContent = label;
    target.append(node);
    return node;
  };
  el(
    "summary",
    t(
      "Wie wird Ihre Software heute ausgeliefert? (optional)|How do you release software today? (optional)",
    ),
  );
  el(
    "p",
    t(
      "Damit wir den Weg von einer Änderung bis zum nächsten Update einschätzen können. Unbekannte Angaben einfach offenlassen. Bitte keine privaten Links oder Zugangsdaten.|This helps us understand how a change reaches your users. Leave unknowns blank. Please don’t share private links or credentials.",
    ),
  );
  const grid = el("div", "");
  grid.className = "fields";
  const controls = {};
  for (const [key, [label, items]] of Object.entries(questions)) {
    const select = el("select", "", el("label", t(label), grid));
    for (const [value, name] of Object.entries({
      "": "Bitte auswählen|Select",
      ...items,
      unknown: "Weiß ich nicht|I don’t know",
    }))
      el("option", t(name), select).value = value;
    controls[key] = select;
  }
  const updates = el("div", "");
  el(
    "p",
    t(
      "Wie viele Updates gingen live? Geschätzte Gesamtzahlen pro Zeitraum reichen.|How many updates went live? Approximate totals for each period are fine.",
    ),
    updates,
  );
  const counts = el("div", "", updates);
  counts.className = "counts";
  for (const d of periods) {
    const n = el(
      "input",
      "",
      el("label", t("Letzte " + d + " Tage|Last " + d + " days"), counts),
    );
    n.type = "number";
    n.inputMode = "numeric";
    n.min = "0";
    n.max = "9999999";
    n.placeholder = "–";
    controls["days" + d] = n;
  }
  const error = el("p", "");
  error.setAttribute("role", "alert");
  function sync() {
    let prev = 0;
    error.textContent = "";
    for (const [key, node] of Object.entries(controls)) {
      const show = !box.hidden && relevant(key, values);
      node.disabled = !show;
      node.parentElement.hidden = !show;
      if (!relevant(key, values)) {
        delete values[key];
        node.value = "";
      }
      node.setCustomValidity("");
      if (show && node.type === "number" && node.value !== "") {
        if (+node.value < prev) {
          error.textContent = t(
            "Ein längerer Zeitraum umfasst auch die kürzeren Zeiträume. Bitte die Zahlen prüfen.|Longer periods include the shorter ones. Please check the totals.",
          );
          node.setCustomValidity(error.textContent);
        }
        prev = +node.value;
      }
    }
    updates.hidden = values.deployment === "offline";
  }
  for (const [key, node] of Object.entries(controls)) {
    node.value = values[key] ?? "";
    node.oninput = () => {
      if (node.value === "") delete values[key];
      else values[key] = node.value;
      sync();
    };
    node.oninvalid = () => (box.open = true);
  }
  sync();
  return {
    show(visible) {
      box.hidden = !visible;
      sync();
    },
    read() {
      return box.hidden ? {} : normalizeInfo(values, () => null);
    },
  };
}
