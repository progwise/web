import { invitation } from "./invitation.mjs";
import { DateTime } from "luxon";
import { randomUUID } from "node:crypto";

export const zone = "Asia/Nicosia";
export const minute = 60000;
export const day = 1440 * minute;
export const iso = (ms) => new Date(ms).toISOString();
export const types = {
  company: [
    "Software consultation for companies",
    "Softwareberatung für Unternehmen",
  ],
  developer: [
    "Development process for developers and agencies",
    "Entwicklungsprozess für Entwickler und Agenturen",
  ],
};

export function slots(now, busy) {
  const today = DateTime.fromMillis(now, { zone }).startOf("day");
  const result = [];
  for (let d = 0; d <= 14; d++) {
    for (const hour of [16, 18]) {
      const t = today.plus({ days: d }).set({ hour, minute: 30 }).toMillis();
      if (t < now + 240 * minute || t > now + 14 * day) continue;
      if (
        !busy.some(
          ([from, to]) => from < t + 80 * minute && to > t - 30 * minute,
        )
      )
        result.push(t);
    }
  }
  return result;
}

export function languageNote(lang) {
  return lang === "de" ? "Gespräch auf Deutsch" : "Call in English";
}

export function events({ id, start, data, link }) {
  const lang = data.callLanguage ?? data.lang;
  const time = (offset) => ({
    dateTime: iso(start + offset * minute),
    timeZone: zone,
  });
  const block = (suffix, summary, a, b) => ({
    id: id + suffix,
    ...(suffix === "a" && data.internalMatch
      ? { description: "Internal skill match · " + data.internalMatch }
      : {}),
    summary,
    start: time(a),
    end: time(b),
    visibility: "private",
    transparency: "opaque",
    reminders: { useDefault: false },
  });
  // Invite the guest only after both private blocks have been reserved.
  return [
    block("a", "Progwise · Preparation", -30, 0),
    block("b", "Progwise · Follow-up", 20, 80),
    {
      id: id + "c",
      summary: "Progwise | " + types[data.type][Number(lang === "de")],
      start: time(0),
      end: time(20),
      visibility: "private",
      transparency: "opaque",
      attendees: [{ email: data.email, displayName: data.name }],
      guestsCanInviteOthers: false,
      conferenceData: {
        createRequest: {
          requestId: randomUUID(),
          conferenceSolutionKey: { type: "hangoutsMeet" },
        },
      },
      description: invitation(data, languageNote(lang), link),
    },
  ];
}

export function google(env, request = fetch) {
  const owner = env.CALENDAR_OWNER;
  const path = "https://www.googleapis.com/calendar/v3/";
  const collection =
    path + "calendars/" + encodeURIComponent(owner) + "/events";
  let token,
    expires = 0;
  async function api(url, method = "GET", body) {
    if (Date.now() >= expires) {
      const response = await request("https://oauth2.googleapis.com/token", {
        method: "POST",
        signal: AbortSignal.timeout(10000),
        body: new URLSearchParams({
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          refresh_token: env.GOOGLE_REFRESH_TOKEN,
          grant_type: "refresh_token",
        }),
      });
      const auth = await response.json();
      if (!response.ok || !auth.access_token)
        throw Error("Google authorization failed");
      token = auth.access_token;
      expires = Date.now() + (auth.expires_in - 60) * 1000;
    }
    const res = await request(url, {
      method,
      signal: AbortSignal.timeout(12000),
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      body: body && JSON.stringify(body),
    });
    if (res.status === 401) expires = 0;
    if (!res.ok)
      throw Object.assign(Error("Google request failed"), {
        status: res.status,
      });
    return res.status === 204 ? null : res.json();
  }
  return {
    async busy(now) {
      const result = await api(path + "freeBusy", "POST", {
        timeMin: iso(now),
        timeMax: iso(now + 15 * day),
        items: [{ id: owner }],
      });
      const calendar = result.calendars?.[owner];
      if (!Array.isArray(calendar?.busy) || calendar.errors?.length)
        throw Error("Availability unavailable");
      return calendar.busy.map(({ start, end }) => {
        if (!(Date.parse(start) < Date.parse(end)))
          throw Error("Invalid interval");
        return [Date.parse(start), Date.parse(end)];
      });
    },
    async insert(event) {
      const options = event.attendees
        ? "?conferenceDataVersion=1&sendUpdates=all"
        : "?sendUpdates=none";
      try {
        await api(collection + options, "POST", event);
      } catch (error) {
        if (error.status !== 409) throw error;
        const current = await api(collection + "/" + event.id);
        if (
          current.status === "cancelled" ||
          Date.parse(current.start?.dateTime) !==
            Date.parse(event.start.dateTime)
        )
          throw error;
      }
    },
    async declined(id, email) {
      const event = await api(
        collection +
          "/" +
          id +
          "?fields=status,attendees(email,responseStatus,organizer)",
      );
      return (
        event.status !== "cancelled" &&
        (event.attendees ?? []).some(
          (guest) =>
            !guest.organizer &&
            guest.email?.toLowerCase() === email.toLowerCase() &&
            guest.responseStatus === "declined",
        )
      );
    },
    async remove(id) {
      try {
        await api(
          collection +
            "/" +
            id +
            "?sendUpdates=" +
            (id.endsWith("c") ? "all" : "none"),
          "DELETE",
        );
      } catch (error) {
        if (![404, 410].includes(error.status)) throw error;
      }
    },
    async mail(to, subject, text, action) {
      const part = (format, content) =>
        [
          "Content-Type: text/" + format + "; charset=UTF-8",
          "Content-Transfer-Encoding: base64",
          "",
          Buffer.from(content)
            .toString("base64")
            .match(/.{1,76}/g)
            .join("\r\n"),
        ].join("\r\n");
      let body = part(
        "plain",
        action
          ? text.replace(action.url, action.label + "\n" + action.url)
          : text,
      );
      if (action) {
        const escape = (value) =>
          value
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;");
        const html = text
          .split("\n\n")
          .map((line) =>
            line === action.url
              ? '<p><a style="display:inline-block;background:#084aca;color:white;padding:12px 20px;border-radius:4px;text-decoration:none" href="' +
                escape(line) +
                '">' +
                escape(action.label) +
                "</a></p>"
              : "<p>" + escape(line) + "</p>",
          )
          .join("");
        const boundary = randomUUID();
        body = [
          'Content-Type: multipart/alternative; boundary="' + boundary + '"',
          "",
          "--" + boundary,
          body,
          "--" + boundary,
          part("html", html),
          "--" + boundary + "--",
          "",
        ].join("\r\n");
      }
      const raw = [
        action ? "From: Progwise <" + owner + ">" : "From: " + owner,
        "To: " + to,
        "Subject: =?UTF-8?B?" + Buffer.from(subject).toString("base64") + "?=",
        "MIME-Version: 1.0",
        body,
      ].join("\r\n");
      await api(
        "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
        "POST",
        { raw: Buffer.from(raw).toString("base64url") },
      );
    },
  };
}
