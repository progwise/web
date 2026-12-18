import { mailBudget } from "./mail-budget.mjs";
import { managementLink } from "./invitation.mjs";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, randomInt, createHash } from "node:crypto";
import {
  slots,
  events,
  types,
  minute,
  day,
  languageNote,
} from "./calendar.mjs";

const key = () => randomBytes(20).toString("hex");
const hash = (value) => createHash("sha256").update(value).digest("hex");
export function reject(status = 400) {
  throw Object.assign(Error("Booking request refused"), { http: status });
}
function details(body) {
  const { type, lang, callLanguage = lang, project } = body;
  if (
    !["existing", "new", "migration"].includes(project) ||
    !["en", "de"].includes(lang) ||
    !["en", "de"].includes(callLanguage) ||
    !Object.hasOwn(types, type) ||
    typeof type !== "string"
  )
    reject();
  const field = (k, max) => {
    const value = body[k];
    if (
      typeof value !== "string" ||
      !value.trim() ||
      value.length > max ||
      /[\x00-\x1f\x7f]/.test(value)
    )
      reject();
    return value.trim();
  };
  const email = field("email", 254).toLowerCase();
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,63}$/.test(email)) reject();
  const website = field("website", 300);
  if (
    !URL.canParse(website) ||
    !/^https?:\/\//i.test(website) ||
    new URL(website).username
  )
    reject();
  const goal =
    typeof body.goal === "string"
      ? body.goal.replace(/[\r\n]/g, " ").trim()
      : "";
  if (!goal || goal.length > 900 || goal.includes("\0")) reject();
  return {
    type,
    lang,
    callLanguage,
    project,
    email,
    website,
    goal,
    name: field("name", 120),
    company: field("company", 160),
  };
}

export function bookings({
  file,
  calendar,
  origin,
  hosts = new Map(),
  captcha,
  dailyMailLimit,
  mailReserve,
  clock = Date.now,
}) {
  const db = new DatabaseSync(file);
  // The retired project chat kept contacts and conversations. Delete what it stored.
  db.exec(`
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY,email TEXT,code TEXT,expires INTEGER,tries INTEGER,payload TEXT);
    CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY,start INTEGER UNIQUE,secret TEXT UNIQUE,payload TEXT,state TEXT,replaces TEXT,notice INTEGER);
    CREATE TABLE IF NOT EXISTS limits(bucket TEXT PRIMARY KEY,expires INTEGER,hits INTEGER);
    DROP TABLE IF EXISTS contacts;
    DROP TABLE IF EXISTS consultation_focus;
    DROP TABLE IF EXISTS conversations;
  `);
  const run = (q, ...args) => db.prepare(q).run(...args);
  const all = (q, ...args) => db.prepare(q).all(...args);
  const one = (q, ...args) => db.prepare(q).get(...args);
  function limit(bucket, count, window = 15 * minute) {
    const hits = db
      .prepare(
        "INSERT INTO limits VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits",
      )
      .get(hash(bucket), clock() + window).hits;
    if (hits > count) reject(429);
  }
  const claimMail = mailBudget(db, clock, dailyMailLimit, mailReserve);
  function send(verification, ...args) {
    claimMail(verification);
    return calendar.mail(...args);
  }
  // Appointments booked through the retired chat name the host whose calendar
  // holds them. Every other booking belongs to the organizer.
  function calendarOf(host) {
    if (host === undefined) return calendar;
    if (!hosts.has(host)) throw Error("Missing booking calendar");
    return hosts.get(host);
  }
  let tail = Promise.resolve();
  function serial(fn) {
    const job = tail.then(fn);
    tail = job.catch(() => {});
    return job;
  }
  async function available(host) {
    const busy = await calendarOf(host).busy(clock());
    for (const { start } of all("SELECT start FROM bookings"))
      busy.push([start, start + 20 * minute]);
    return slots(clock(), busy);
  }
  async function remove(id) {
    const row = one("SELECT payload,start,secret FROM bookings WHERE id=?", id);
    const data = JSON.parse(row.payload);
    // Find the calendar first. A missing host must leave the booking untouched.
    const ownerCalendar = calendarOf(data.host);
    run("UPDATE bookings SET state='removing' WHERE id=?", id);
    for (const suffix of ["c", "a", "b"])
      await ownerCalendar.remove(id + suffix);
    const lang = data.callLanguage ?? data.lang;
    await ownerCalendar.removeCopies?.({
      start: row.start,
      title: "Progwise | " + types[data.type][Number(lang === "de")],
      link: managementLink(origin, lang, row.secret),
    });
    run("DELETE FROM bookings WHERE id=?", id);
  }
  function lookup(secret) {
    if (typeof secret !== "string" || !/^[a-f0-9]{40}$/.test(secret))
      reject(404);
    const row = one(
      "SELECT * FROM bookings WHERE secret=? AND state='active' AND start>?",
      secret,
      clock(),
    );
    if (!row) reject(404);
    return row;
  }
  async function reserve(start, payload, old = null) {
    const data = JSON.parse(payload);
    if (
      !Number.isSafeInteger(start) ||
      !(await available(data.host)).includes(start)
    )
      reject(409);
    const id = key(),
      secret = key();
    run(
      "INSERT INTO bookings VALUES(?,?,?,?,'pending',?,0)",
      id,
      start,
      secret,
      payload,
      old,
    );
    try {
      const link = managementLink(
        origin,
        data.callLanguage ?? data.lang,
        secret,
      );
      for (const event of events({ id, start, data, link }))
        await calendarOf(data.host).insert(event);
    } catch (error) {
      await remove(id);
      throw error;
    }
    // A replacement is committed before the previous invitation is withdrawn.
    // Calendar sends the confirmation. Skip reminder thresholds already reached.
    run(
      "UPDATE bookings SET state='active', notice=? WHERE id=?",
      reminderStage(start - clock()),
      id,
    );
    if (old)
      await retirePrevious(id, old).catch(() =>
        console.error("Cancellation queued for retry"),
      );
    return { start, secret };
  }
  async function retirePrevious(id, old) {
    if (one("SELECT id FROM bookings WHERE id=?", old)) await remove(old);
    run("UPDATE bookings SET replaces=NULL WHERE id=?", id);
  }
  function reminderStage(left) {
    return left <= 60 * minute ? 3 : left <= day ? 2 : 1;
  }
  async function remind(row) {
    const data = JSON.parse(row.payload);
    const { email, type, callLanguage: lang = data.lang } = data;
    const de = lang === "de";
    const left = row.start - clock();
    if (left <= 0) return;
    const stage = reminderStage(left);
    if (stage === 1 || row.notice >= stage) return;
    const when = new Intl.DateTimeFormat(de ? "de-DE" : "en-GB", {
      timeZone: "Asia/Nicosia",
      dateStyle: "full",
      timeStyle: "short",
    }).format(row.start);
    const subject = de ? "Terminerinnerung" : "Appointment reminder";
    const link = managementLink(origin, lang, row.secret);
    const message = de
      ? "Zypernzeit. Den Google-Meet-Link finden Sie in der Kalendereinladung.\n\nTermin verschieben oder absagen"
      : "Cyprus time. Your calendar invitation contains the Google Meet link.\n\nReschedule or cancel";
    await send(
      false,
      email,
      "Progwise – " + subject,
      [
        types[type][Number(de)],
        languageNote(lang),
        when + " · " + message,
        link,
      ].join("\n"),
    );
    run("UPDATE bookings SET notice=? WHERE id=?", stage, row.id);
  }
  async function request(action, body, ip) {
    run("DELETE FROM limits WHERE expires<=?", clock());
    limit("all:" + ip, 120);
    if (action === "captcha") return { sitekey: captcha.sitekey };
    if (action === "slots")
      return {
        slots: await available(
          body.secret
            ? JSON.parse(lookup(body.secret).payload).host
            : undefined,
        ),
      };

    if (action === "code") {
      const data = details(body);
      limit("send:" + ip, 12);
      const token = body.captcha;
      if (
        typeof token !== "string" ||
        !token.trim() ||
        token.length > 2048 ||
        !(await captcha.verify(token, action))
      )
        reject(422);
      // Siteverify redemption may propagate slowly. Consume once locally as well.
      if (
        !run(
          "INSERT OR IGNORE INTO limits VALUES(?,?,1)",
          hash("captcha:" + token),
          clock() + 5 * minute,
        ).changes
      )
        reject(422);
      limit("mail:" + data.email, 3);
      limit("mail-day:" + data.email, 6, day);
      limit("send-day:" + ip, 48, day);
      if (
        !Number.isSafeInteger(body.start) ||
        !(await available()).includes(body.start)
      )
        reject(409);
      const id = key();
      const code = String(randomInt(100000, 1000000));
      run(
        "INSERT INTO requests VALUES(?,?,?,?,0,?)",
        id,
        data.email,
        hash(id + code),
        clock() + 10 * minute,
        JSON.stringify({ ...data, start: body.start }),
      );
      try {
        await send(
          true,
          data.email,
          data.lang === "de"
            ? "Progwise – Bestätigungscode"
            : "Progwise verification code",
          data.lang === "de"
            ? code +
                " ist Ihr Code für die Terminbuchung. Er gilt zehn Minuten."
            : code +
                " is your code for your booking. It expires in ten minutes.",
        );
      } catch (error) {
        run("DELETE FROM requests WHERE id=?", id);
        throw error;
      }
      return { id };
    }
    if (action === "confirm") {
      if (typeof body.id !== "string" || typeof body.code !== "string")
        reject();
      const r = one(
        "UPDATE requests SET tries=tries+1 WHERE id=? AND expires>? AND tries<5 RETURNING *",
        body.id,
        clock(),
      );
      if (!r) reject(410);
      if (hash(body.id + body.code) !== r.code)
        reject(r.tries >= 5 ? 410 : 403);
      run("DELETE FROM requests WHERE id=?", r.id);
      return serial(() => reserve(JSON.parse(r.payload).start, r.payload));
    }
    return serial(async () => {
      const row = lookup(body.secret);
      if (action === "info") {
        const {
          type,
          lang,
          callLanguage = lang,
          project,
        } = JSON.parse(row.payload);
        return { start: row.start, type, callLanguage, project };
      }
      if (action === "cancel") {
        await remove(row.id);
        return { cancelled: true };
      }
      if (action === "move") return reserve(body.start, row.payload, row.id);
      reject(404);
    });
  }
  let nextResponseCheck = 0;
  function maintain() {
    return serial(async () => {
      run("DELETE FROM requests WHERE expires<=?", clock());
      run(
        "DELETE FROM bookings WHERE state='active' AND start<? AND replaces IS NULL",
        clock() - day,
      );
      const checkResponses = clock() >= nextResponseCheck;
      if (checkResponses) nextResponseCheck = clock() + 5 * minute;
      let checked = 0;
      for (const row of all("SELECT * FROM bookings ORDER BY start")) {
        try {
          if (row.state !== "active") await remove(row.id);
          else {
            if (row.replaces) await retirePrevious(row.id, row.replaces);
            if (!checkResponses || row.start <= clock()) continue;
            const { email, host } = JSON.parse(row.payload);
            const declined = await calendarOf(host).declined(
              row.id + "c",
              email,
            );
            checked++;
            if (row.start <= clock()) continue;
            if (declined) await remove(row.id);
            else await remind(row);
          }
        } catch {
          console.error("Booking maintenance will retry", row.state);
        }
      }
      if (checkResponses) console.info("Booking RSVPs checked", checked);
    });
  }
  return { request, maintain, close: () => db.close() };
}
