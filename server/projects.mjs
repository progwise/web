import { randomBytes } from "node:crypto";
import { describeInfo, normalizeInfo } from "./project-info.mjs";
import { day } from "./calendar.mjs";

export function projects({
  run,
  one,
  all,
  mail,
  origin,
  clock,
  recipient,
  reject,
}) {
  run(
    "CREATE TABLE IF NOT EXISTS conversations(token TEXT PRIMARY KEY,email TEXT,expires INTEGER,remind INTEGER,payload TEXT)",
  );
  function validate(body) {
    const { type, lang, kind } = body;
    if (
      !["company", "developer"].includes(type) ||
      !["en", "de"].includes(lang) ||
      !["save", "proposal", "contact"].includes(kind)
    )
      reject();
    function field(k, max) {
      const v = body[k];
      if (
        typeof v !== "string" ||
        !v.trim() ||
        v.length > max ||
        /[\x00-\x1f\x7f]/.test(v)
      )
        reject();
      return v.trim();
    }
    const email = field("email", 254).toLowerCase();
    if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,63}$/.test(email)) reject();
    const base = { kind, type, lang, email };
    if (kind !== "contact" && body.info)
      base.info = normalizeInfo(body.info, reject);
    if (kind === "contact")
      return {
        ...base,
        name: field("name", 120),
        company: field("company", 160),
      };
    if (kind === "proposal") {
      if (!recipient) reject(503);
      const phone = field("phone", 40);
      if (
        !/^\+?[0-9 ()./-]+$/.test(phone) ||
        !/^\d{7,15}$/.test(phone.replace(/\D/g, ""))
      )
        reject();
      const brief = body.brief;
      if (
        typeof brief !== "string" ||
        !brief.trim() ||
        brief.length > 3500 ||
        brief.includes("\0")
      )
        reject();
      return {
        ...base,
        phone,
        brief: brief.trim(),
        name: field("name", 120),
        company: field("company", 160),
        callback: field("callback", 150),
        zone: field("zone", 80),
      };
    }
    const { turns } = body;
    if (!Array.isArray(turns) || !turns.length || turns.length > 100) reject();
    const clean = turns.map((turn) => {
      if (!turn) reject();
      const { key, question, answer, choice } = turn;
      if (
        ![key, question, answer].every(
          (x) => typeof x === "string" && x.length <= 600,
        ) ||
        !/^[a-z]{1,24}$/.test(key) ||
        !Number.isInteger(choice) ||
        choice < -1 ||
        choice > 10
      )
        reject();
      return {
        key,
        question,
        answer,
        choice,
        ...(["A", "B", "C", "D"].includes(turn.conversationStage)
          ? { conversationStage: turn.conversationStage }
          : {}),
      };
    });
    return {
      ...base,
      focus: ["business", "technical", "mixed"].includes(body.focus)
        ? body.focus
        : "unclear",
      turns: clean,
      reminder: body.reminder === true,
    };
  }
  function stop(email) {
    run("UPDATE conversations SET remind=NULL WHERE email=?", email);
  }
  async function sendLink(data, token, reminding = false) {
    const de = data.lang === "de";
    const url =
      origin + (de ? "/de" : "") + "/project/?type=" + data.type + "#" + token;
    await mail(
      data.email,
      de
        ? "Ihr Gespräch mit Progwise fortsetzen"
        : "Continue your conversation with Progwise",
      [
        reminding
          ? de
            ? "Sie wollten Ihr Gespräch später fortsetzen. Hier ist noch einmal Ihr persönlicher Link."
            : "You asked us to remind you to continue your conversation. Here’s your private link."
          : de
            ? "Ihr Gespräch ist für 30 Tage gespeichert."
            : "Your conversation is saved for 30 days.",
        de
          ? "Öffnen Sie den Link und bestätigen Sie Ihre E-Mail-Adresse erneut. Dann können Sie fortfahren oder das gespeicherte Gespräch unter „Optionen“ löschen. Bitte leiten Sie den Link nicht weiter."
          : "Open this link and verify your email address again. You can then continue or delete your saved conversation under “Options”. Please keep the link private.",
        url,
      ].join("\n\n"),
    );
  }
  async function submit(data) {
    if (data.kind === "proposal") {
      await mail(
        recipient,
        "Progwise – Written proposal request",
        [
          "Requested callback before preparing a written proposal",
          data.name + " · " + data.company,
          data.email,
          data.phone,
          data.callback + " (" + data.zone + ")",
          data.type + " / " + data.lang,
          "Prospect-approved brief",
          data.brief,
          describeInfo(data.info, data.lang),
        ].join("\n"),
      );
      stop(data.email);
      return { submitted: true };
    }
    const token = randomBytes(32).toString("hex");
    run(
      "INSERT INTO conversations VALUES (?,?,?,?,?)",
      token,
      data.email,
      clock() + 30 * day,
      null,
      JSON.stringify({
        focus: data.focus,
        info: data.info,
        turns: data.turns,
        type: data.type,
        lang: data.lang,
      }),
    );
    try {
      await sendLink(data, token);
    } catch (e) {
      run("DELETE FROM conversations WHERE token=?", token);
      throw e;
    }
    stop(data.email);
    if (data.reminder)
      run(
        "UPDATE conversations SET remind=? WHERE token=?",
        clock() + 3 * day,
        token,
      );
    return { saved: true, token };
  }
  function access(action, { token }, email) {
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) reject(404);
    const row = one(
      "SELECT payload,email FROM conversations WHERE token=? AND expires>?",
      token,
      clock(),
    );
    if (!row || email !== row.email) reject(404);
    if (action === "forget") {
      run("DELETE FROM conversations WHERE token=?", token);
      return { deleted: true };
    }
    run("UPDATE conversations SET remind=NULL WHERE token=?", token);
    return JSON.parse(row.payload);
  }
  async function maintain() {
    run("DELETE FROM conversations WHERE expires<=?", clock());
    for (const row of all(
      "SELECT token,email,payload FROM conversations WHERE remind<=?",
      clock(),
    )) {
      if (
        !run(
          "UPDATE conversations SET remind=NULL WHERE token=? AND remind IS NOT NULL",
          row.token,
        ).changes
      )
        continue;
      try {
        await sendLink(
          { ...JSON.parse(row.payload), email: row.email },
          row.token,
          true,
        );
      } catch (error) {
        if (error.mailLimit) {
          run(
            "UPDATE conversations SET remind=? WHERE token=?",
            (Math.floor(clock() / day) + 1) * day,
            row.token,
          );
          continue;
        }
        console.error("Project reminder delivery failed");
      }
    }
  }
  return { validate, submit, stop, access, maintain };
}
