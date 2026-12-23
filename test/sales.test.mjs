import test from "node:test";
import assert from "node:assert/strict";
import { report, sales } from "../server/sales.mjs";
import { website } from "../server/http.mjs";

test("source totals weight by opens, separate direct bookings and keep repeated labels distinct", () => {
  const data = report([
    { x: "booking-open-wp-demo", y: 8 },
    { x: "booking-open-wp-footer", y: 2 },
    { x: "booking-confirmed-wp-demo", y: 1 },
    { x: "booking-confirmed-direct", y: 2 },
    { x: "booking-confirmed-choice-top", y: 1 },
  ]);
  assert.equal(data.confirmed, 2);
  assert.equal(data.otherConfirmed, 2);
  assert.equal(data.rate, 0.2);
  assert.equal(data.groups[1].rate, 0.1);
  assert.equal(data.groups[3].rate, null);
  const rows = data.groups.flatMap((g) => g.rows);
  assert.equal(rows.length, 14);
  for (const id of ["wp-result", "pforte-result"])
    assert.equal(rows.find(row => row.id === id).position, "Ergebnis der Demo");
  assert.throws(() => report([{ x: "wrong", y: "invalid" }]));
});
test("private dashboard enforces origin, authentication, rate limit and logout", async (t) => {
  const origin = "https://www.progwise.net";
  const calls = [];
  const handler = sales("production", async (url, options) => {
    calls.push(String(url));
    if (options.method === "POST")
      return JSON.parse(options.body).password === "valid"
        ? Response.json({ token: "private-token" })
        : new Response(null, { status: 401 });
    assert.equal(options.headers.Authorization, "Bearer private-token");
    assert.match(
      String(url),
      /^http:\/\/umami:3000\/api\/websites\/production\/metrics\?type=(event|path)/,
    );
    if (url.searchParams.get("type") === "path")
      return Response.json([{ x: "/", y: 5 }]);
    return Response.json([{ x: "booking-open-home-company", y: 1 }]);
  });
  const server = website({}, origin, null, "public", null, handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const call = (path, body = {}, cookie = "", from = origin) =>
    fetch("http://127.0.0.1:" + server.address().port + "/api/sales/" + path, {
      method: "POST",
      headers: { origin: from, "Content-Type": "application/json", cookie },
      body: JSON.stringify(body),
    });
  assert.equal((await call("report")).status, 401);
  const login = { username: "admin", password: "valid" };
  assert.equal(
    (await call("login", login, "", "https://other.invalid")).status,
    403,
  );
  assert.equal(calls.length, 0);
  const response = await call("login", login);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const cookie = response.headers.get("set-cookie");
  assert.match(cookie, /Secure; HttpOnly; SameSite=Strict/);
  assert.doesNotMatch(cookie + (await response.text()), /private-token/);
  const key = cookie.split(";")[0];
  assert.equal((await call("report", { days: 2 }, key)).status, 400);
  assert.equal(
    (await (await call("report", { days: 7 }, key)).json()).opens,
    1,
  );
  assert.equal((await call("logout", {}, key)).status, 200);
  assert.equal((await call("report", {}, key)).status, 401);
  for (let i = 0; i < 4; i++)
    assert.equal(
      (await call("login", { username: "admin", password: "wrong" })).status,
      401,
    );
  assert.equal((await call("login", login)).status, 429);
});

test("landing views combine both languages once and distinguish clicks from form loads", () => {
  const data = report(
    [
      { x: "booking-click-wp-demo", y: 2 },
      { x: "booking-click-wp-footer", y: 1 },
      { x: "booking-open-wp-demo", y: 4 },
    ],
    [
      { x: "/", y: 5 },
      { x: "/de/wordpress/", y: 4 },
      { x: "/wordpress/", y: 6 },
      { x: "/workshops/", y: 100 },
    ],
  );
  assert.equal(data.views, 15);
  assert.equal(data.clickRate, 0.2);
  assert.equal(data.groups[1].views, 10);
  assert.equal(data.groups[1].clickRate, 0.3);
  assert.equal(data.groups[1].rows.find((r) => r.id === "wp-demo").clicks, 2);
  assert.equal(data.groups[1].opens, 4);
  assert.equal(data.groups[2].clickRate, null);
});

test("retired header sources retain historical counts without empty rows", () => {
  const data = report([
    { x: "booking-open-wp-header", y: 2 },
    { x: "booking-confirmed-wp-header", y: 1 },
  ]);
  assert.equal(data.rate, 0.5);
  assert.deepEqual(
    data.groups
      .flatMap((g) => g.rows)
      .filter((row) => row.id.endsWith("-header"))
      .map((row) => row.id),
    ["wp-header"],
  );
});
