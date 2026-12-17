// One active conversation per tab, language and audience. Storage may be disabled.
export function tabSession(lang, type, storage = () => window.sessionStorage) {
  const key = "progwise:conversation:v1:" + lang + ":" + type;
  function clear() {
    try {
      storage().removeItem(key);
    } catch {
      /* The in-memory chat still works. */
    }
  }
  function load(token) {
    try {
      const state = JSON.parse(storage().getItem(key));
      if (!state) return null;
      if (
        !/^[a-f0-9]{40}$/.test(state.session) ||
        !Array.isArray(state.turns) ||
        typeof state.draft !== "string" ||
        !(state.expires > Date.now())
      ) {
        clear();
        return null;
      }
      if (token && state.token !== token) return null;
      return state;
    } catch {
      clear();
      return null;
    }
  }
  function save(state) {
    try {
      storage().setItem(key, JSON.stringify(state));
    } catch {
      clear();
    }
  }
  function loadRequest(id) {
    const state = load();
    return id && state?.verifiedRequest === id ? state : null;
  }
  return { clear, load, loadRequest, save };
}
