import { bookingCopy } from "../../server/booking-copy.mjs";

const de = document.documentElement.lang === "de";
const lang = de ? "de" : "en";
const t = (en: string, german: string) => (de ? german : en);
const el = (id: string) => document.getElementById(id)!;
interface Appointment {
  start: number;
  firstName?: string;
  source?: string;
  type: string;
  callLanguage: string;
  hostName?: string;
  canPrepare?: boolean;
  hasGoal?: boolean;
  notesShared?: boolean;
}
export function displayAppointment(data: Appointment) {
  const copy = bookingCopy({ source: data.source }, lang);
  const host = data.hostName || "Michael Vogt";
  const name = data.firstName ? ", " + data.firstName : "";
  el("welcome").textContent =
    t("I look forward to our call", "Ich freue mich auf unser Gespräch") +
    name +
    "!";
  noteRecipient(host, !!data.notesShared);
  el("host-name").textContent = host + " · Progwise";
  el("host-picture").hidden = host !== "Michael Vogt";
  el("appointment-topic").textContent =
    copy?.title ??
    (data.type === "developer"
      ? t("Your development process", "Ihr Entwicklungsprozess")
      : t("Your software project", "Ihr Softwareprojekt"));
  const locale = de ? "de-DE" : "en-GB";
  const date = new Date(data.start);
  const when = el("appointment-date") as HTMLTimeElement;
  when.dateTime = date.toISOString();
  when.textContent = date.toLocaleDateString(locale, { dateStyle: "full" });
  el("appointment-time").textContent = date.toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
  el("call-format").textContent =
    t("20 minutes", "20 Minuten") +
    " · Google Meet · " +
    (data.callLanguage === "de"
      ? t("German", "Deutsch")
      : t("English", "Englisch"));
  el("prepare").hidden = !data.canPrepare;
  el("prep-question").textContent =
    (data.hasGoal
      ? t(
          "What decision would you like to be able to make after the call?",
          "Welche Entscheidung möchten Sie nach unserem Gespräch treffen können?",
        )
      : copy?.question) ??
    t(
      "What would you like to clarify during the call?",
      "Was möchten Sie im Gespräch klären?",
    );
  el("confirmed-title").focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

export function noteRecipient(host: string, shared: boolean) {
  el("share-info").textContent =
    t(
      "Only the text below will be saved in the private preparation and follow-up events for " +
        host +
        ". It won’t appear in your invitation.",
      "Nur der folgende Text wird in den privaten Terminen zur Vor- und Nachbereitung von " +
        host +
        " gespeichert. Ihre Einladung bleibt unverändert.",
    ) +
    (shared
      ? t(
          " Sharing again replaces the previous notes.",
          " Erneutes Teilen ersetzt die bisherigen Notizen.",
        )
      : "");
  el("share-submit").textContent = shared
    ? t("Replace shared notes", "Geteilte Notizen ersetzen")
    : t("Share notes", "Notizen teilen");
}

type Turn = { question: string; answer: string };
export function setupPreparation(
  send: (
    turns: Turn[],
    summarize?: boolean,
  ) => Promise<{
    question?: string;
    ready?: boolean;
    summary?: string;
    needsContext?: boolean;
  }>,
  share: (notes: string) => Promise<void>,
) {
  const toggle = el("open-chat"),
    chat = el("prep-chat"),
    log = el("prep-log"),
    status = el("prep-status");
  const form = el("prep-form") as HTMLFormElement;
  const input = el("prep-input") as HTMLTextAreaElement;
  const submit = form.querySelector("button")!;
  const turns: Turn[] = [];
  toggle.onclick = () => {
    chat.hidden = !chat.hidden;
    toggle.setAttribute("aria-expanded", String(!chat.hidden));
    toggle.textContent = chat.hidden
      ? t("Prepare for the call with AI", "Gespräch mit KI vorbereiten")
      : t("Hide chat", "Chat ausblenden");
    if (!chat.hidden) chat.scrollIntoView({ block: "nearest" });
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    const answer = input.value.trim();
    if (!answer || submit.disabled) return;
    const turn = {
      question: log.lastElementChild!.textContent!.slice(0, 600),
      answer,
    };
    review.disabled = submit.disabled = input.readOnly = true;
    status.textContent = t("Preparing your reply…", "Die KI antwortet …");
    try {
      const result = await send([...turns, turn]);
      if (!result.question) throw Error();
      turns.push(turn);
      const mine = document.createElement("p"),
        reply = document.createElement("p");
      mine.textContent = answer;
      mine.className = "mine";
      reply.textContent = result.question;
      log.append(mine, reply);
      input.value = "";
      status.textContent = "";
      el("notes").hidden = false;
      review.hidden = !shareForm.hidden;
      if (shareStatus.dataset.success)
        shareStatus.textContent = t(
          "New messages have not been shared.",
          "Neue Nachrichten wurden noch nicht geteilt.",
        );
      if (turns.length === 17) form.hidden = true;
      review.textContent = t(
        "Finish and summarise",
        "Chat abschließen und zusammenfassen",
      );
      if (
        (result.ready || turns.length === 17) &&
        (!draft.value || draft.value === generated)
      ) {
        await showSummary();
        return;
      }
      if (!chat.hidden) reply.scrollIntoView({ block: "nearest" });
    } catch {
      status.textContent = t(
        "The chat is unavailable. Your appointment is still confirmed.",
        "Der Chat ist gerade nicht verfügbar. Ihre Buchung bleibt unverändert.",
      );
    } finally {
      review.disabled = submit.disabled = input.readOnly = false;
    }
  };
  const review = el("review-notes") as HTMLButtonElement;
  const shareForm = el("share-form") as HTMLFormElement;
  const draft = el("shared-notes") as HTMLTextAreaElement;
  const shareStatus = el("share-status");
  const confirmShare = el("share-submit") as HTMLButtonElement;
  const dismiss = el("dismiss-notes") as HTMLButtonElement;
  let previous = "",
    generated = "",
    summarizedTurns = 0;
  function count() {
    const n = draft.value.trim().length;
    el("note-count").textContent =
      n > 6000
        ? t(
            "Shorten by " + (n - 6000) + " characters.",
            "Bitte um " + (n - 6000) + " Zeichen kürzen.",
          )
        : n + t(" of 6,000 characters", " von 6.000 Zeichen");
    confirmShare.disabled = !n || n > 6000 || draft.value.trim() === previous;
  }
  draft.oninput = count;
  function closeReview() {
    shareForm.hidden = true;
    form.hidden = turns.length >= 17;
    review.hidden = false;
    review.textContent = t("Review summary", "Zusammenfassung ansehen");
    review.setAttribute("aria-expanded", "false");
    review.focus({ preventScroll: true });
  }
  dismiss.onclick = closeReview;
  let manualAt = -1;
  review.onclick = () => showSummary();
  async function showSummary() {
    if (input.value.trim()) {
      status.textContent = t(
        "Send or clear your unfinished message first.",
        "Bitte senden oder löschen Sie zuerst Ihre noch offene Nachricht.",
      );
      input.focus();
      return;
    }
    shareStatus.textContent = "";
    status.textContent = "";
    const notice = el("draft-notice");
    const manual = manualAt === turns.length;
    const needsDraft = !manual && summarizedTurns !== turns.length;
    const retain =
      needsDraft &&
      draft.value &&
      draft.value !== generated &&
      !window.confirm(
        t(
          "Replace your edits with a new summary of the entire chat?",
          "Ihre Änderungen durch eine neue Zusammenfassung des gesamten Chats ersetzen?",
        ),
      );
    form.hidden = true;
    review.hidden = true;
    if (needsDraft && !retain) {
      status.textContent = t(
        "Drafting your summary…",
        "Die KI erstellt Ihre Zusammenfassung …",
      );
      try {
        const { summary, needsContext } = await send(turns, true);
        if (needsContext && turns.length < 17) {
          manualAt = turns.length;
          closeReview();
          review.textContent = t(
            "Write my own notes",
            "Eigene Notizen schreiben",
          );
          status.textContent = t(
            "What would you like to discuss with Michael? Please describe a task or question in one sentence, or write your own notes. Nothing has been shared.",
            "Was möchten Sie mit Michael besprechen? Beschreiben Sie eine Aufgabe oder Frage in einem Satz oder schreiben Sie eigene Notizen. Es wurde nichts geteilt.",
          );
          input.scrollIntoView({ block: "nearest" });
          return;
        }
        if (needsContext) {
          notice.textContent = t(
            "There is no clear meeting topic yet. You can write your own notes.",
            "Das Gesprächsthema ist noch unklar. Sie können eigene Notizen schreiben.",
          );
        } else {
          if (!summary?.trim()) throw Error();
          generated = draft.value = summary;
          summarizedTurns = turns.length;
          notice.textContent = t(
            "Check the AI draft before sharing. Nothing has been sent to the calendar yet.",
            "Prüfen Sie den KI-Entwurf vor dem Teilen. Er wurde noch nicht im Kalender gespeichert.",
          );
        }
      } catch {
        notice.textContent = t(
          "The AI couldn’t create a new draft. You can write your own notes or go back and try again.",
          "Die KI konnte keinen neuen Entwurf erstellen. Sie können selbst Notizen schreiben oder zurückgehen und es erneut versuchen.",
        );
      }
      status.textContent = "";
    } else if (manual) {
      notice.textContent = t(
        "Review your notes before sharing.",
        "Prüfen Sie Ihre Notizen vor dem Teilen.",
      );
    } else if (retain) {
      notice.textContent = t(
        "Your edits have been kept. New messages are not included.",
        "Ihre Änderungen bleiben erhalten. Neue Nachrichten sind noch nicht berücksichtigt.",
      );
    } else if (previous && previous === draft.value.trim()) {
      notice.textContent = t(
        "You have already shared this version.",
        "Diese Version haben Sie bereits geteilt.",
      );
    }
    review.setAttribute("aria-expanded", "true");
    shareForm.hidden = false;
    count();
    if (!chat.hidden) shareForm.scrollIntoView({ block: "nearest" });
  }
  shareForm.onsubmit = async (event) => {
    event.preventDefault();
    if (confirmShare.disabled) return;
    const value = draft.value.trim();
    confirmShare.disabled = dismiss.disabled = draft.readOnly = true;
    shareStatus.textContent = t("Sharing…", "Notizen werden geteilt …");
    try {
      await share(value);
      previous = value;
      closeReview();
      shareStatus.dataset.success = "true";
      shareStatus.textContent = t(
        "Your notes are in the private preparation and follow-up events.",
        "Ihre Notizen stehen jetzt in den privaten Terminen zur Vor- und Nachbereitung.",
      );
    } catch (error) {
      shareStatus.textContent =
        error === 404
          ? t(
              "This appointment is no longer active.",
              "Dieser Termin ist nicht mehr aktiv.",
            )
          : t(
              "Sharing could not be confirmed. Please try again.",
              "Das Teilen konnte nicht bestätigt werden. Bitte versuchen Sie es erneut.",
            );
    } finally {
      dismiss.disabled = draft.readOnly = false;
      count();
      if (!chat.hidden) shareStatus.scrollIntoView({ block: "nearest" });
    }
  };
  el("notes").onclick = () => {
    const notes = Array.from(log.children, (p) => p.textContent).join("\n\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([notes], { type: "text/plain;charset=utf-8" }),
    );
    link.download = t("Call-notes.txt", "Gesprächsnotizen.txt");
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
}
