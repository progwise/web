// The editable message is the only draft. Changes made by typing also update the buttons.
export function selected(value, label) {
  return value
    .split(/[,;\n]/)
    .some((part) => part.trim().toLowerCase() === label.toLowerCase());
}

export function toggleTechnology(value, label) {
  if (!selected(value, label)) {
    const draft = value.trimEnd();
    return draft ? draft + (/[,;]$/.test(draft) ? " " : ", ") + label : label;
  }
  return value
    .split(/[,;\n]/)
    .map((part) => part.trim())
    .filter((part) => part && part.toLowerCase() !== label.toLowerCase())
    .join(", ");
}
