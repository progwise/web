// Only contact Cloudflare when a visitor asks for an email.
async function load() {
  if (window.turnstile) return window.turnstile;
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const timer = setTimeout(fail, 15000);
    function fail() {
      clearTimeout(timer);
      script.remove();
      reject(422);
    }
    script.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.onerror = fail;
    script.onload = () => {
      if (!window.turnstile) return fail();
      clearTimeout(timer);
      resolve(window.turnstile);
    };
    document.head.append(script);
  });
}

export async function challenge(api, action, status) {
  const { sitekey } = await api("captcha");
  const widget = await load();
  const box = document.createElement("div");
  status.after(box);
  let id, timer;
  try {
    return await new Promise((resolve, reject) => {
      const fail = () => reject(422);
      timer = setTimeout(fail, 120000);
      id = widget.render(box, {
        sitekey,
        action,
        language: document.documentElement.lang,
        appearance: "interaction-only",
        size: "flexible",
        retry: "never",
        callback: resolve,
        "error-callback": fail,
        "timeout-callback": fail,
        "expired-callback": fail,
        "before-interactive-callback": () =>
          box.scrollIntoView({ block: "nearest" }),
      });
    });
  } catch {
    throw 422;
  } finally {
    clearTimeout(timer);
    if (id !== undefined) widget.remove(id);
    box.remove();
  }
}
