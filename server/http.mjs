import { createServer } from "node:http";
import sirv from "sirv";
import { reject } from "./bookings.mjs";

export function website(service, origin, proxy = false) {
  const files = sirv("dist", { dev: false, extensions: ["html"] });
  return createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (!req.url.startsWith("/api/")) {
      if (!["GET", "HEAD"].includes(req.method))
        return res.writeHead(405).end();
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
      const ip = proxy ? req.headers["x-real-ip"] : req.socket.remoteAddress;
      if (!ip) reject(403);
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (
          size >
          (req.url === "/api/project-submit"
            ? 256000
            : ["/api/project-code", "/api/discuss"].includes(req.url)
              ? 32768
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
      const result = await service.request(req.url.slice(5), body, ip);
      res.end(JSON.stringify(result));
    } catch (error) {
      if (!error.http)
        console.error("Booking service error", error.status ?? "internal");
      res.writeHead(error.http ?? 503).end("{}");
    }
  });
}
