import { mailBudget } from "./mail-budget.mjs";
import { team } from "./team.mjs";
import { normalizeInfo, emailAction } from "./project-info.mjs";
import { companyDomain } from "./business.mjs";
import { projects } from "./projects.mjs";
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
    ...(body.fromConversation === true ? { fromConversation: true } : {}),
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
  recipient,
  advise,
  lookup: lookupBusiness,
  members,
  captcha,
  dailyMailLimit,
  mailReserve,
  clock = Date.now,
}) {
  const roster = team(calendar, members);
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY,email TEXT,code TEXT,expires INTEGER,tries INTEGER,payload TEXT);
    CREATE TABLE IF NOT EXISTS bookings(id TEXT PRIMARY KEY,start INTEGER UNIQUE,secret TEXT UNIQUE,payload TEXT,state TEXT,replaces TEXT,notice INTEGER);
    CREATE TABLE IF NOT EXISTS contacts(tokenHash TEXT PRIMARY KEY, expires INTEGER, purge INTEGER, name TEXT, company TEXT, email TEXT);
    CREATE TABLE IF NOT EXISTS consultation_focus(tokenHash TEXT PRIMARY KEY, focus TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS limits(bucket TEXT PRIMARY KEY,expires INTEGER,hits INTEGER);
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
  const projectService = projects({
    run,
    one,
    all,
    mail: (...args) => send(false, ...args),
    origin,
    clock,
    recipient,
    reject,
  });
  let tail = Promise.resolve();
  function serial(fn) {
    const job = tail.then(fn);
    tail = job.catch(() => {});
    return job;
  }
  async function available(host) {
    const busy = await roster.calendar(host).busy(clock());
    for (const { start } of all("SELECT start FROM bookings"))
      busy.push([start, start + 20 * minute]);
    return slots(clock(), busy);
  }
  async function remove(id) {
    run("UPDATE bookings SET state='removing' WHERE id=?", id);
    const row = one("SELECT payload,start,secret FROM bookings WHERE id=?", id);
    const data = JSON.parse(row.payload);
    const ownerCalendar = roster.calendar(data.host);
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
        await roster.calendar(data.host).insert(event);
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
    projectService.stop(data.email);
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
    if (action === "advisor") return { enabled: !!advise };
    if (
      [
        "discuss",
        "business",
        "project-submit",
        "project-book",
        "project-slots",
        "project-session",
        "resume",
        "forget",
      ].includes(action)
    ) {
      if (typeof body.session !== "string") reject(401);
      const contact = one(
        "SELECT name,company,email FROM contacts WHERE tokenHash=? AND expires>?",
        hash(body.session),
        clock(),
      );
      if (!contact) reject(401);
      if (action === "project-session") return { contact: { ...contact } };
      if (action === "business") {
        const domain = companyDomain(contact.email);
        if (!domain || !lookupBusiness) return { unavailable: true };
        if (
          !["company", "developer"].includes(body.type) ||
          !["de", "en"].includes(body.lang)
        )
          reject();
        limit("website-session:" + body.session, 1);
        limit("website:" + contact.email, 3);
        limit("website-ip:" + ip, 10);
        limit("website-total", 50);
        try {
          return (
            (await lookupBusiness(domain, body.lang, body.type)) ?? {
              unavailable: true,
            }
          );
        } catch {
          return { unavailable: true };
        }
      }
      const digest = hash(body.session);
      const focus =
        one("SELECT focus FROM consultation_focus WHERE tokenHash=?", digest)
          ?.focus ?? "unclear";
      const remember = (value) =>
        run(
          "INSERT OR REPLACE INTO consultation_focus VALUES(?,?)",
          digest,
          value ?? "unclear",
        );
      if (action === "resume" || action === "forget") {
        const result = projectService.access(action, body, contact.email);
        remember(result.focus);
        return result;
      }
      if (action === "project-submit") {
        if (!["proposal", "save"].includes(body.kind)) reject();
        const data = projectService.validate({ ...body, ...contact, focus });
        limit("project-submit:" + contact.email, 4);
        limit("submit:" + ip, 12);
        return projectService.submit(data);
      }
      if (action === "project-slots") {
        const host = roster.recommend(focus);
        return { host, focus, slots: await available(host.id) };
      }
      if (action === "project-book") {
        const data = details({ ...body, ...contact, fromConversation: true });
        data.host = roster.recommend(focus).id;
        if (["business", "technical", "mixed"].includes(focus)) {
          const match = roster.recommend(focus, true);
          if (match.id !== data.host) data.internalMatch = match.name;
        }
        if (body.host !== undefined && body.host !== data.host) reject(409);
        if (data.project === "existing" || data.project === "migration")
          data.info = normalizeInfo(body.info, reject);
        limit("project-book:" + contact.email, 3);
        return serial(() =>
          reserve(body.start, JSON.stringify({ ...data, start: body.start })),
        );
      }
      limit("chat:" + contact.email, 24);
      if (!advise) return { fallback: true };
      limit("advisor:" + ip, 30);
      limit("advisor-global", 150);
      const { lang, type, turns } = body;
      if (
        !["en", "de"].includes(lang) ||
        !["developer", "company"].includes(type) ||
        !Array.isArray(turns) ||
        !turns.length ||
        turns.length > 17 ||
        !turns.every(
          (t) =>
            t &&
            [t.question, t.answer].every(
              (x) => typeof x === "string" && x.length <= 600,
            ),
        )
      )
        reject();
      const info = normalizeInfo(body.info, reject);
      try {
        // Keep verified details out of AI input, including when repeated in free text.
        const redact = (text) =>
          Object.values(contact).reduce(
            (v, part) =>
              part.length >= 3
                ? v.replace(
                    new RegExp(
                      "(?<![\\p{L}\\p{N}\\p{M}])" +
                        part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") +
                        "(?![\\p{L}\\p{N}\\p{M}])",
                      "giu",
                    ),
                    "[private]",
                  )
                : v,
            text,
          );
        const reply = await advise({
          info,
          informal:
            typeof body.informal === "boolean" ? body.informal : undefined,
          lang,
          type,
          turns: turns.map(
            ({ question, answer, choice, conversationStage }) => ({
              conversationStage: ["A", "B", "C", "D"].includes(
                conversationStage,
              )
                ? conversationStage
                : undefined,
              selected: Number.isInteger(choice) && choice >= 0,
              question: redact(question),
              answer: redact(answer),
            }),
          ),
        });
        if (reply.focus) remember(reply.focus);
        return reply;
      } catch {
        console.error("Advisor fallback");
        return { fallback: true };
      }
    }
    if (action === "slots")
      return {
        slots: await available(
          body.secret
            ? JSON.parse(lookup(body.secret).payload).host
            : undefined,
        ),
      };

    if (action === "code" || action === "project-code") {
      const isProject = action === "project-code";
      const data = isProject ? projectService.validate(body) : details(body);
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
        !isProject &&
        (!Number.isSafeInteger(body.start) ||
          !(await available()).includes(body.start))
      )
        reject(409);
      const id = key();
      const de = data.lang === "de";
      const chat = data.kind === "contact";
      const code = chat ? key() : String(randomInt(100000, 1000000));
      if (chat && body.resume) {
        if (
          typeof body.resume !== "string" ||
          !/^[a-f0-9]{64}$/.test(body.resume)
        )
          reject();
        data.resume = body.resume;
      }
      // A delivered link can be opened before the sender returns.
      run(
        "INSERT INTO requests VALUES(?,?,?,?,0,?)",
        id,
        data.email,
        hash(id + code),
        clock() + 10 * minute,
        JSON.stringify(isProject ? data : { ...data, start: body.start }),
      );
      try {
        if (chat) {
          const url =
            origin +
            (de ? "/de" : "") +
            "/project/?type=" +
            data.type +
            "#start=" +
            id +
            "." +
            code;
          const firstName = data.name.split(/\s+/)[0];
          const greeting = /^[\p{L}\p{M}’'-]{1,40}$/u.test(firstName)
            ? (de ? "Hallo " : "Hi ") + firstName + ","
            : de
              ? "Hallo!"
              : "Hello!";
          const topic =
            data.type === "company"
              ? de
                ? "Ihr Projekt"
                : "your project"
              : de
                ? "Ihre Arbeit an Kundenprojekten"
                : "how you work on client projects";
          await send(
            true,
            data.email,
            de
              ? "Ihr persönliches Gespräch mit Progwise"
              : "Your call with Progwise",
            [
              greeting,
              de
                ? "Erzählen Sie uns vorab ein wenig über " +
                  topic +
                  ". So können wir uns gezielt auf unser Gespräch vorbereiten."
                : "To help us prepare for your call, tell us a little about " +
                  topic +
                  ".",
              de
                ? "Über „Termin buchen“ können Sie jederzeit eine passende Zeit für das 20-minütige Gespräch wählen."
                : "Choose “Book a call” at any point to pick a time for your 20-minute conversation.",
              url,
              de
                ? "Der Link ist persönlich und gilt einmalig für 10 Minuten. Bitte nicht weiterleiten."
                : "This private link works once and expires in 10 minutes. Please don’t forward it.",
              de
                ? "Falls Sie den Link nicht angefordert haben, ignorieren Sie diese E-Mail einfach."
                : "If you didn’t request this link, you can ignore this email.",
              de ? "Viele Grüße vom Progwise-Team" : "The Progwise team",
            ].join("\n\n"),
            {
              url,
              label: emailAction(data.lang, data.resume),
            },
          );
        } else {
          const purpose = isProject
            ? data.kind === "save"
              ? de
                ? "zum Speichern des Gesprächs"
                : "to save your conversation"
              : de
                ? "für die Angebotsanfrage"
                : "for your proposal request"
            : de
              ? "für die Terminbuchung"
              : "for your booking";
          await send(
            true,
            data.email,
            de ? "Progwise – Bestätigungscode" : "Progwise verification code",
            de
              ? code + " ist Ihr Code " + purpose + ". Er gilt zehn Minuten."
              : code +
                  " is your code " +
                  purpose +
                  ". It expires in ten minutes.",
          );
        }
      } catch (error) {
        run("DELETE FROM requests WHERE id=?", id);
        throw error;
      }
      return chat ? { sent: true } : { id };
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
      const data = JSON.parse(r.payload);
      if (data.kind === "contact") {
        const session = key();
        const expires = clock() + 120 * minute;
        run(
          "INSERT INTO contacts VALUES(?,?,?,?,?,?)",
          hash(session),
          expires,
          clock() + 30 * day,
          data.name,
          data.company,
          data.email,
        );
        return {
          session,
          expires,
          contact: {
            name: data.name,
            company: data.company,
            email: data.email,
          },
          resume: data.resume,
        };
      }
      if (data.kind) return projectService.submit(data);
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
      run("DELETE FROM contacts WHERE purge<=?", clock());
      run(
        "DELETE FROM consultation_focus WHERE tokenHash NOT IN (SELECT tokenHash FROM contacts WHERE expires>?)",
        clock(),
      );
      await projectService.maintain();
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
            const declined = await roster
              .calendar(host)
              .declined(row.id + "c", email);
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
