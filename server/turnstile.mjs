export function turnstile(env, request = fetch) {
  const sitekey = env.TURNSTILE_SITE_KEY;
  const secret = env.TURNSTILE_SECRET_KEY;
  const hostname = new URL(env.ORIGIN).hostname;
  if (
    !sitekey ||
    !secret ||
    /^[123]x0{10}/.test(secret) ||
    /^[123]x0{10}/.test(sitekey)
  )
    throw Error("Real Turnstile credentials required");
  return {
    sitekey,
    async verify(token, action) {
      try {
        const response = await request(
          "https://challenges.cloudflare.com/turnstile/v0/siteverify",
          {
            method: "POST",
            body: new URLSearchParams({ secret, response: token }),
            signal: AbortSignal.timeout(8000),
            redirect: "error",
          },
        );
        if (!response.ok) return false;
        const result = await response.json();
        return (
          result.success === true &&
          result.hostname === hostname &&
          result.action === action
        );
      } catch {
        return false;
      }
    },
  };
}
