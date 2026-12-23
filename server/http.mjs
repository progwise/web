import { createServer } from "node:http";
import { resolve4 } from "node:dns/promises";
import { isIP } from "node:net";
import sirv from "sirv";
import { reject } from "./bookings.mjs";

export function proxyConfig(origin, env, resolve = resolve4) {
  const local = origin.startsWith("http://");
  if (local && (env.TRUST_PROXY ?? "0") === "0") return null;
  const peer = env.TRUSTED_PROXY ?? env.TRUSTED_PROXY_IP;
  if (env.TRUST_PROXY !== "1" || (env.TRUSTED_PROXY && env.TRUSTED_PROXY_IP))
    throw Error("Configure exactly one trusted proxy for HTTPS");
  if (isIP(peer ?? "")) return peer;
  if (peer !== "tasks.gateway") throw Error("Invalid trusted proxy");
  // Check the immediate peer against current Swarm tasks on every request.
  // Never retain an old IP after rescheduling or a failed lookup.
  return async (ip) => {
    try {
      return (await resolve(peer)).includes(ip);
    } catch {
      return false;
    }
  };
}
export function website(
  service,
  origin,
  proxy = null,
  root = "dist",
  stats,
  sales,
) {
  const files = sirv(root, { dev: false, extensions: ["html"] });
  return createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (!req.url.startsWith("/api/")) {
      if (/^\/de\/vertrieb(?:[/?]|$)/.test(req.url)) {
        res.setHeader("Cache-Control", "private, no-store");
        res.setHeader("X-Robots-Tag", "noindex, nofollow");
        res.setHeader(
          "Content-Security-Policy",
          "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
        );
      }
      if (!["GET", "HEAD"].includes(req.method))
        return res.writeHead(405).end();
      // Links to the retired chat lead to the booking form for the same
      // audience. The empty fragment keeps browsers from passing on a chat token.
      const retired = /^\/(de\/)?project\/?(?:\?(.*))?$/.exec(req.url);
      if (retired) {
        const developer =
          new URLSearchParams(retired[2]).get("type") === "developer";
        const location =
          "/" +
          (retired[1] ?? "") +
          "book/" +
          (developer ? "?type=developer" : "");
        return res.writeHead(302, { Location: location + "#" }).end();
      }
      if (
        stats &&
        req.method === "GET" &&
        req.headers["sec-fetch-dest"] === "document" &&
        !req.headers["sec-purpose"] &&
        !req.headers.purpose &&
        req.headers.dnt !== "1" &&
        req.headers["sec-gpc"] !== "1"
      ) {
        res.once("finish", () => {
          if (res.statusCode === 200) void stats.view(req.url);
        });
      }
      return files(req, res, () => res.writeHead(404).end("Not found"));
    }
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    try {
      if (
        req.method !== "POST" ||
        req.headers.origin !== origin ||
        req.headers["content-type"] !== "application/json"
      )
        reject(403);
      const peer = req.socket.remoteAddress?.replace(/^::ffff:/, "");
      if (proxy) {
        const trusted =
          typeof proxy === "function" ? await proxy(peer) : peer === proxy;
        if (!trusted) reject(403);
      }
      const ip = proxy ? req.headers["x-real-ip"] : peer;
      if (typeof ip !== "string" || !isIP(ip)) reject(403);
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (
          size >
          (["/api/prepare", "/api/share-notes"].includes(req.url)
            ? 49152
            : 8192)
        )
          reject(413);
        chunks.push(chunk);
      }
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString());
      } catch {
        reject();
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) reject();
      if (req.url === "/api/booking-click") {
        if (req.headers.dnt !== "1" && req.headers["sec-gpc"] !== "1")
          void stats?.click(body.source, body.lang);
        return res.writeHead(204).end();
      }
      if (req.url.startsWith("/api/sales/")) {
        if (!sales) reject(404);
        res.setHeader("Cache-Control", "private, no-store");
        const data = await sales(req.url.slice(11), body, ip, req.headers, res);
        return res.end(JSON.stringify(data));
      }
      const result = await service.request(req.url.slice(5), body, ip);
      res.end(JSON.stringify(result));
    } catch (error) {
      if (!error.http)
        console.error("Booking service error", error.status ?? "internal");
      res.writeHead(error.http ?? 503).end("{}");
    }
  });
}
