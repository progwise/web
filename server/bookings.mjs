import { bookingCopy, bookingIntro } from "./booking-copy.mjs";
import { bookingContext, position } from "./booking-context.mjs";
import { mailBudget } from "./mail-budget.mjs";
import { managementLink } from "./invitation.mjs";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, randomInt, createHash } from "node:crypto";
import {
  slots,
  events,
  meetingTitle,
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
function givenName(name) {
  const firstName = name.split(/\s+/)[0];
  return /^[\p{L}\p{M}’'-]{1,40}$/u.test(firstName) ? firstName : "";
}
function salutation(name, de) {
  const firstName = givenName(name);
  return firstName
    ? (de ? "Hallo " : "Hi ") + firstName + ","
    : de
      ? "Hallo!"
      : "Hello!";
}

function details(body) {
  const { type, lang, callLanguage = lang } = body;
  const entry = bookingContext(body.source, body.check);
  const quick = body.quick === true && body.confirmByLink === true;
  if (quick && (!entry.source || entry.source.startsWith("wp-"))) reject();
  const project = quick
    ? entry.source.startsWith("pforte-")
      ? "existing"
      : undefined
    : body.project;
  if (
    (!quick && !["existing", "new", "migration"].includes(project)) ||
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
  const website = quick ? undefined : field("website", 300);
  if (
    !quick &&
    (!URL.canParse(website) ||
      !/^https?:\/\//i.test(website) ||
      new URL(website).username ||
      new URL(website).password)
  )
    reject();
  const answer = quick ? (body.initialAnswer ?? "") : body.goal;
  if (
    typeof answer !== "string" ||
    answer.length > (quick ? 600 : 900) ||
    answer.includes("\0")
  )
    reject();
  const goal = answer.replace(/[\r\n]/g, " ").trim();
  if (!quick && !goal) reject();
  return {
    type,
    lang,
    callLanguage,
    project,
    email,
    website,
    goal,
    ...entry,
    position: position(body.position, reject),
    name: field("name", 120),
    company: field("company", 160),
  };
}

export function bookings({
  file,
  calendar,
  origin,
  hosts = new Map(),
  advise,
  writeBooking,
  captcha,
  dailyMailLimit,
  mailReserve,
  stats,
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
      // Bookings created before company-specific titles use the old summary.
      title:
        data.meetingTitle ??
        "Progwise | " + types[data.type][Number(lang === "de")],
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
  async function personalize(data) {
    if (!writeBooking || !data.goal?.trim()) return;
    try {
      const copy = await writeBooking({
        goal: data.goal,
        source: data.source,
        lang: data.lang,
        callLanguage: data.callLanguage,
      });
      if (copy) {
        data.invitationIntro = copy.invitation;
        return copy.email;
      }
    } catch {
      console.warn("Booking copy unavailable, using templates");
    }
  }
  async function reserve(start, payload, old = null) {
    const data = JSON.parse(payload);
    data.meetingTitle = meetingTitle(data);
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
      JSON.stringify(data),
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
    if (!old) void stats?.confirmed(data.lang, data.source);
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
        data.meetingTitle ?? types[type][Number(de)],
        languageNote(lang),
        when + " · " + message,
        link,
      ].join("\n"),
    );
    run("UPDATE bookings SET notice=? WHERE id=?", stage, row.id);
  }
  function appointment(data) {
    return {
      type: data.type,
      callLanguage: data.callLanguage ?? data.lang,
      project: data.project,
      firstName: givenName(data.name),
      source: data.source,
      hostName: data.hostName ?? "Michael Vogt",
      canPrepare: !!advise,
      hasGoal: !!data.goal,
      notesShared: !!data.sharedNotes,
    };
  }
  async function prepare(body, ip, contact, preparationTopic) {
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
      const summarize = body.summarize === true;
      const reply = await advise({
        ...(summarize ? { summarize: true } : {}),
        preparationTopic,
        lang,
        type,
        turns: turns.map(({ question, answer }) => ({
          question: redact(question),
          answer: redact(answer),
        })),
      });
      if (summarize && reply.needsContext) return { needsContext: true };
      if (summarize) return { summary: reply.summary };
      return {
        question: reply.question,
        ...(reply.ready ? { ready: true } : {}),
      };
    } catch {
      console.error("Advisor fallback");
      return { fallback: true };
    }
  }
  async function request(action, body, ip) {
    run("DELETE FROM limits WHERE expires<=?", clock());
    limit("all:" + ip, 120);
    if (action === "captcha") return { sitekey: captcha.sitekey };
    if (action === "prepare") {
      const data = JSON.parse(lookup(body.secret).payload);
      const { name, email, company, position = "", type } = data;
      const topic =
        bookingCopy(data, body.lang)?.title ??
        types[type][Number(body.lang === "de")];
      return prepare(
        { type, lang: body.lang, turns: body.turns, summarize: body.summarize },
        ip,
        { name, email, company, position },
        topic,
      );
    }
    if (action === "slots")
      return {
        slots: await available(
          body.secret
            ? JSON.parse(lookup(body.secret).payload).host
            : undefined,
        ),
      };

    if (action === "code") {
      const byLink = body.confirmByLink === true;
      const data = details(body);
      let when;
      if (byLink) {
        if (
          !Number.isSafeInteger(body.start) ||
          typeof body.zone !== "string" ||
          body.zone.length > 80
        )
          reject();
        try {
          when = new Intl.DateTimeFormat(
            data.lang === "de" ? "de-DE" : "en-GB",
            {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              timeZoneName: "short",
              timeZone: body.zone,
            },
          ).format(body.start);
        } catch {
          reject();
        }
      }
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
      const de = data.lang === "de";
      const code = byLink ? key() : String(randomInt(100000, 1000000));
      // Reserve verification capacity before spending model tokens.
      claimMail(true);
      const emailIntro =
        body.skipAI === "yes" ? undefined : await personalize(data);
      // A delivered link can be opened before the sender returns.
      run(
        "INSERT INTO requests VALUES(?,?,?,?,0,?)",
        id,
        data.email,
        hash(id + code),
        clock() + 10 * minute,
        JSON.stringify({
          ...data,
          start: body.start,
          ...(byLink ? { confirmByLink: true } : {}),
        }),
      );
      try {
        if (byLink) {
          const url =
            origin + (de ? "/de" : "") + "/book/#confirm=" + id + "." + code;
          const label = de ? "Termin bestätigen" : "Confirm appointment";
          const copy = bookingCopy(data, data.lang);
          const topic = copy?.title ?? types[data.type][Number(de)];
          const intro = emailIntro ?? bookingIntro(data.source, data.lang);
          await calendar.mail(
            data.email,
            label + " – " + topic,
            [
              salutation(data.name, de),
              de
                ? "vielen Dank für Ihre Terminanfrage."
                : "Thank you for requesting a call.",
              intro,
              when +
                (de
                  ? " · 20 Minuten · Google Meet"
                  : " · 20 minutes · Google Meet"),
              url,
              de
                ? "Der Link gilt 10 Minuten und kann einmal verwendet werden. Wenn der Termin noch frei ist, erhalten Sie nach der Bestätigung die Kalendereinladung mit dem Google-Meet-Link."
                : "This link works once and expires in 10 minutes. If the time is still available when you confirm, you’ll receive a calendar invitation with the Google Meet link.",
              de
                ? "Ich freue mich auf unser Gespräch!"
                : "I look forward to speaking with you!",
              de
                ? "Viele Grüße\nMichael Vogt\nGründer von Progwise"
                : "Best regards,\nMichael Vogt\nFounder of Progwise",
              de
                ? "Bitte leiten Sie den Link nicht weiter. Falls Sie keinen Termin angefragt haben, ignorieren Sie diese E-Mail."
                : "Keep this link private. If you did not request a call, please ignore this email.",
            ]
              .filter(Boolean)
              .join("\n\n"),
            { url, label },
          );
        } else {
          const purpose = de ? "für die Terminbuchung" : "for your booking";
          await calendar.mail(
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
      const data = JSON.parse(r.payload);
      if ((body.confirmByLink === true) !== (data.confirmByLink === true))
        reject(403);
      run("DELETE FROM requests WHERE id=?", r.id);
      if (data.kind) reject(410);
      const booking = await serial(() => reserve(data.start, r.payload));
      if (!data.confirmByLink) return booking;
      return { ...booking, ...appointment(data) };
    }
    return serial(async () => {
      const row = lookup(body.secret);
      if (action === "info")
        return { start: row.start, ...appointment(JSON.parse(row.payload)) };
      if (action === "share-notes") {
        const notes =
          typeof body.notes === "string"
            ? body.notes.trim().replace(/\r\n?/g, "\n")
            : "";
        if (
          !notes ||
          notes.length > 6000 ||
          /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(notes)
        )
          reject();
        const data = JSON.parse(row.payload);
        if (notes !== data.sharedNotes) {
          limit("share-notes:" + row.id, 8);
          await calendarOf(data.host).shareNotes(
            row.id,
            row.start,
            data.sharedNotes,
            notes,
            data,
          );
          run(
            "UPDATE bookings SET payload=? WHERE id=?",
            JSON.stringify({ ...data, sharedNotes: notes }),
            row.id,
          );
        }
        return { shared: true };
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
