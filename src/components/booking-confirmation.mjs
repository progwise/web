// The marker is not a credential. Only the email contains the one-time secret.
// A preview in another browser must not confirm simply by loading the page.
const key = "progwise:pending-booking";
export function markRequest(id) {
  try {
    localStorage.setItem(
      key,
      JSON.stringify({ id, until: Date.now() + 600000 }),
    );
  } catch {
    // Without storage, show an explicit confirmation button.
  }
}
export function requestedHere(id) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    if (!value) return false;
    if (value.id === id || value.until <= Date.now())
      localStorage.removeItem(key);
    return value.id === id && value.until > Date.now();
  } catch {
    return false;
  }
}
