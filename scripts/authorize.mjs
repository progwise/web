// Run only on a trusted workstation. Never publish this listener.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { parseEnv } from "node:util";
import { createServer } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { google } from "../server/calendar.mjs";
const redirect_uri = "http://127.0.0.1:53687/google/callback";
const owner = process.argv[2] || "michael.vogt@progwise.net";
if (!/^[a-z0-9._+-]+@progwise\.net$/i.test(owner))
  throw Error("Use a Progwise owner account");
if (existsSync(".env"))
  throw Error("Keep the existing .env safe before reauthorizing");
const { GOOGLE_CLIENT_ID: client_id, GOOGLE_CLIENT_SECRET: client_secret } =
  parseEnv(readFileSync(".env.local", "utf8"));
if (!client_id?.endsWith(".apps.googleusercontent.com") || !client_secret)
  throw Error("Fill .env.local first");
const state = randomBytes(32).toString("hex");
const code_verifier = randomBytes(48).toString("base64url");
const scope = ["calendar.events.owned", "calendar.freebusy", "gmail.send"].map(
  (s) => "https://www.googleapis.com/auth/" + s,
);
const params = new URLSearchParams({
  client_id,
  redirect_uri,
  scope: scope.join(" "),
  access_type: "offline",
  prompt: "consent",
  login_hint: owner,
  response_type: "code",
  state,
  code_challenge_method: "S256",
  code_challenge: createHash("sha256")
    .update(code_verifier)
    .digest("base64url"),
});
const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (req.url === "/" && req.headers.host === "127.0.0.1:53687") {
    return res
      .writeHead(302, {
        Location: "https://accounts.google.com/o/oauth2/v2/auth?" + params,
      })
      .end();
  }
  const url = new URL(req.url, redirect_uri);
  if (
    req.headers.host !== "127.0.0.1:53687" ||
    url.pathname !== "/google/callback" ||
    url.searchParams.get("state") !== state
  )
    return res.writeHead(400).end();
  server.close();
  try {
    const code = url.searchParams.get("code");
    if (!code) throw Error();
    const result = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        client_id,
        client_secret,
        code,
        redirect_uri,
        code_verifier,
        grant_type: "authorization_code",
      }),
    });
    const token = await result.json();
    if (
      !token.refresh_token ||
      !scope.every((s) => token.scope.split(" ").includes(s))
    )
      throw Error();
    const resultOwner = await fetch(
      "https://www.googleapis.com/calendar/v3/calendars/" +
        encodeURIComponent(owner) +
        "/events?maxResults=1&fields=summary,accessRole",
      { headers: { authorization: "Bearer " + token.access_token } },
    );
    if (!resultOwner.ok || (await resultOwner.json()).accessRole !== "owner")
      throw Error();
    const env = {
      ORIGIN: "https://www.progwise.net",
      CALENDAR_OWNER: owner,
      GOOGLE_CLIENT_ID: client_id,
      GOOGLE_CLIENT_SECRET: client_secret,
      GOOGLE_REFRESH_TOKEN: token.refresh_token,
      TRUST_PROXY: "0",
    };
    await google(env).busy(Date.now());
    writeFileSync(
      ".env",
      Object.entries(env)
        .map(([k, v]) => k + "=" + v)
        .join("\n") + "\n",
      { mode: 0o600, flag: "wx" },
    );
    res.end("Calendar access verified. You can close this window.");
    console.log("Saved private .env. Keep it outside version control.");
  } catch {
    res
      .writeHead(400)
      .end("Setup failed. Check permissions and whether .env already exists.");
    process.exitCode = 1;
  }
});
server.listen(53687, "127.0.0.1", () =>
  console.log("Open http://127.0.0.1:53687/ in a local browser"),
);
setTimeout(() => server.close(), 600000).unref();
