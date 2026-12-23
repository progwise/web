import { randomBytes } from "node:crypto";
import { DateTime } from "luxon";
import { sources, bookingActions } from "./booking-context.mjs";
import { reject } from "./bookings.mjs";

import { landingPaths } from "./analytics.mjs";
const home = {
  "home-top": "Kostenlos Potenzial prüfen",
  "home-company": "Kostenlos Potenzial prüfen",
  "home-developer": "Entwickler und Agenturen · Ablauf besprechen",
};
function totals(rows, views) {
  const clicks = rows.reduce((sum, r) => sum + r.clicks, 0);

  const opens = rows.reduce((sum, r) => sum + r.opens, 0);
  const confirmed = rows.reduce((sum, r) => sum + r.confirmed, 0);
  return {
    clicks,
    views,
    clickRate: views ? clicks / views : null,
    opens,
    confirmed,
    rate: opens ? confirmed / opens : null,
  };
}
function parseCounts(metrics) {
  const counts = new Map();
  if (!Array.isArray(metrics) || metrics.length >= 100) reject(502);
  for (const { x, y } of metrics) {
    if (
      typeof x !== "string" ||
      !Number.isSafeInteger(Number(y)) ||
      Number(y) < 0
    )
      reject(502);
    counts.set(x, Number(y));
  }
  return counts;
}
export function report(metrics, paths = []) {
  const counts = parseCounts(metrics);
  const hits = parseCounts(paths);
  const pages = new Map();
  for (const [id, label] of Object.entries(sources)) {
    const [page, position] = label.split(" · ");
    if (!pages.has(page)) pages.set(page, []);
    const opens = counts.get("booking-open-" + id) ?? 0;
    const confirmed = counts.get("booking-confirmed-" + id) ?? 0;
    const clicks = counts.get("booking-click-" + id) ?? 0;
    // Keep retired navigation buttons visible only for periods with activity.
    if (id.endsWith("-header") && !clicks && !opens && !confirmed) continue;
    pages.get(page).push({
      id,
      button: bookingActions[id]?.de ?? home[id],
      position: id.endsWith("-header")
        ? position
        : id === "home-top"
          ? "Oben"
          : id.startsWith("home-")
            ? "Unten"
            : position,
      clicks,
      opens,
      confirmed,
      rate: opens ? confirmed / opens : null,
    });
  }
  const groups = Array.from(pages, ([page, rows]) => ({
    page,
    rows,
    ...totals(
      rows,
      landingPaths[rows[0].id.split("-")[0]].reduce(
        (sum, path) => sum + (hits.get(path) ?? 0),
        0,
      ),
    ),
  }));
  let otherConfirmed = 0,
    otherOpens = 0;
  for (const [name, count] of counts) {
    const match = /^booking-(open|confirmed)-(.+)$/.exec(name);
    if (!match || Object.hasOwn(sources, match[2])) continue;
    if (match[1] === "confirmed") otherConfirmed += count;
    else otherOpens += count;
  }
  return {
    groups,
    ...totals(
      groups,
      groups.reduce((sum, g) => sum + g.views, 0),
    ),
    otherConfirmed,
    otherOpens,
  };
}

const cookie = "__Host-pw-sales";
const ttl = 8 * 3600;
export function sales(site, request = fetch) {
  if (!site) return;
  const sessions = new Map();
  let attempts = [];
  return async (route, body, ip, headers, res) => {
    const now = Date.now();
    for (const [key, value] of sessions)
      if (value.expires <= now) sessions.delete(key);
    const sid = headers.cookie
      ?.split(/;\s*/)
      .find((c) => c.startsWith(cookie + "="))
      ?.slice(cookie.length + 1);
    const setCookie = (value, seconds) =>
      res.setHeader(
        "Set-Cookie",
        cookie +
          "=" +
          value +
          "; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=" +
          seconds,
      );
    if (route === "logout") {
      sessions.delete(sid);
      setCookie("", 0);
      return {};
    }
    let token = sessions.get(sid)?.token;
    const login = route === "login";
    if (!login && route !== "report") reject(404);
    const days = body.days ?? 30;
    if (![1, 7, 30, 90, 365].includes(days)) reject();
    const options = () => ({
      redirect: "error",
      signal: AbortSignal.timeout(6000),
    });
    if (login) {
      attempts = attempts.filter((a) => now - a.time < 600000);
      if (
        attempts.length >= 50 ||
        attempts.filter((a) => a.ip === ip).length >= 5
      )
        reject(429);
      attempts.push({ ip, time: now });
      if (
        body.username !== "admin" ||
        typeof body.password !== "string" ||
        !body.password
      )
        reject(401);
      const auth = await request("http://umami:3000/api/auth/login", {
        ...options(),
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "admin", password: body.password }),
      });
      if (!auth.ok) reject(auth.status >= 500 ? 503 : 401);
      token = (await auth.json()).token;
    }
    if (typeof token !== "string" || !token) reject(401);
    const end = DateTime.fromMillis(now, { zone: "Europe/Berlin" });
    const start = end.startOf("day").minus({ days: days - 1 });
    const url = new URL(
      "http://umami:3000/api/websites/" + encodeURIComponent(site) + "/metrics",
    );
    async function metrics(type) {
      const target = new URL(url);
      target.search = new URLSearchParams({
        type,
        startAt: String(start.toMillis()),
        endAt: String(now),
        limit: "100",
      });
      const response = await request(target, {
        ...options(),
        headers: { Authorization: "Bearer " + token },
      });
      if ([401, 403].includes(response.status)) {
        sessions.delete(sid);
        reject(401);
      }
      if (!response.ok) reject(502);
      return response.json();
    }
    const result = report(
      ...(await Promise.all([metrics("event"), metrics("path")])),
    );
    if (login) {
      sessions.delete(sid);
      const key = randomBytes(32).toString("hex");
      sessions.set(key, { token, expires: now + ttl * 1000 });
      setCookie(key, ttl);
    }
    return {
      ...result,
      period:
        start.toFormat("dd.MM.yyyy") +
        " – " +
        end.toFormat("dd.MM.yyyy, HH:mm") +
        " Uhr (Berlin)",
    };
  };
}
