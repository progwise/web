import { isWebsiteCheck, sources } from "./booking-context.mjs";
import {
  invitation,
  preparation,
  followUp,
  sharedNotes,
} from "./invitation.mjs";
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

const topics = {
  wp: [
    "Moving off WordPress and managing your website",
    "WordPress ablösen und die Website selbst pflegen",
  ],
  pforte: [
    "Improving your software with AI",
    "Eigene Software mit KI weiterentwickeln",
  ],
  choice: ["AI tool or custom software?", "KI-Tool oder eigene Software?"],
  home: ["Your software project", "Ihr Softwareprojekt"],
  developer: [
    "Your development process with AI",
    "Ihr Entwicklungsprozess mit KI",
  ],
};

export function meetingTitle(data) {
  const de = (data.callLanguage ?? data.lang) === "de";
  const prefix = data.company + " × Progwise | ";
  if (isWebsiteCheck(data.source))
    return prefix + (de ? "Kostenloser Website-Check" : "Free website review");
  if (!Object.hasOwn(sources, data.source))
    return prefix + types[data.type][Number(de)];
  const page =
    data.source === "home-developer" ? "developer" : data.source.split("-")[0];
  return (
    prefix +
    topics[page][Number(de)] +
    (de ? " – Kostenloses Erstgespräch" : " – Free initial consultation")
  );
}

export function events({ id, start, data, link }) {
  const lang = data.callLanguage ?? data.lang;
  const time = (offset) => ({
    dateTime: iso(start + offset * minute),
    timeZone: zone,
  });
  const block = (suffix, summary, a, b) => ({
    id: id + suffix,
    description: suffix === "a" ? preparation(data) : followUp(data),
    summary,
    start: time(a),
    end: time(b),
    visibility: "private",
    transparency: "opaque",
    reminders: { useDefault: false },
  });
  // Invite the guest only after both private blocks have been reserved.
  return [
    block("a", data.company + " · Vorbereitung", -30, 0),
    block("b", data.company + " · Nachbereitung", 20, 80),
    {
      id: id + "c",
      summary: data.meetingTitle ?? meetingTitle(data),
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

export function updatedNotes(current, previous, notes) {
  const newBlock = sharedNotes(notes);
  // Older entries used one newline and a closing label, with or without bold headings.
  const legacy = (bold) =>
    sharedNotes(previous, bold).replace("\n\n", "\n") +
    "\n<i>Ende der geteilten Notizen</i>";
  // Prefer the longest match when a retry extends or shortens the old text.
  const candidates = previous
    ? [newBlock, sharedNotes(previous), legacy(true), legacy(false)]
    : [newBlock];
  const oldBlock = candidates
    .sort((a, b) => b.length - a.length)
    .find((block) => current.includes(block));
  if (oldBlock === newBlock) return current;
  if (previous && !oldBlock) throw Error("Preparation notes changed");
  return oldBlock
    ? current.replace(oldBlock, () => newBlock)
    : [current, newBlock].filter(Boolean).join("\n\n");
}

export function google(env, request = fetch) {
  const owner = env.CALENDAR_OWNER;
  const path = "https://www.googleapis.com/calendar/v3/";
  const collection =
    path + "calendars/" + encodeURIComponent(owner) + "/events";
  let token,
    expires = 0;
  async function api(url, method = "GET", body, etag) {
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
        ...(etag ? { "If-Match": etag } : {}),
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
    async shareNotes(id, start, previous, notes, data) {
      // Validate both private events before touching either description.
      const updates = await Promise.all(
        [
          ["a", -30, 0],
          ["b", 20, 80],
        ].map(async ([suffix, from, to]) => {
          const url = collection + "/" + id + suffix;
          const event = await api(url);
          if (
            !event.etag ||
            event.status !== "confirmed" ||
            event.visibility !== "private" ||
            event.attendeesOmitted ||
            event.attendees?.length ||
            event.recurringEventId ||
            Date.parse(event.start?.dateTime) !== start + from * minute ||
            Date.parse(event.end?.dateTime) !== start + to * minute
          )
            throw Error("Private calendar event unavailable");
          const current = event.description ?? "";
          // Follow-up blocks created before this feature had no description.
          const description =
            suffix === "b" && !current && data
              ? followUp({ ...data, sharedNotes: notes })
              : updatedNotes(current, previous, notes);
          return { url, etag: event.etag, current, description };
        }),
      );
      for (const { url, etag, current, description } of updates) {
        if (description !== current)
          await api(url + "?sendUpdates=none", "PATCH", { description }, etag);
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
    async removeCopies({ start, title, link }) {
      // A calendar client can import a guestless copy under a UUID-based
      // Google event ID. Never send the private management link as a query.
      const end = start + 20 * minute;
      const params = new URLSearchParams({
        timeMin: iso(start),
        timeMax: iso(end),
        singleEvents: "true",
        fields:
          "nextPageToken,items(id,etag,status,eventType,summary,start,end,description,organizer(self),attendees(email),attendeesOmitted,recurringEventId)",
      });
      const copies = [];
      for (;;) {
        const page = await api(collection + "?" + params);
        for (const item of page.items ?? []) {
          if (
            /^_[0-9a-v]{58}$/.test(item.id) &&
            item.etag &&
            item.status === "confirmed" &&
            item.eventType === "default" &&
            !item.recurringEventId &&
            item.organizer?.self &&
            !item.attendeesOmitted &&
            !item.attendees?.length &&
            item.summary === title &&
            Date.parse(item.start?.dateTime) === start &&
            Date.parse(item.end?.dateTime) === end &&
            item.description?.includes(link)
          )
            copies.push(item);
        }
        if (!page.nextPageToken) break;
        params.set("pageToken", page.nextPageToken);
      }
      for (const copy of copies) {
        try {
          await api(
            collection + "/" + copy.id + "?sendUpdates=none",
            "DELETE",
            undefined,
            copy.etag,
          );
        } catch (error) {
          if (![404, 410].includes(error.status)) throw error;
        }
      }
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
  };
}
