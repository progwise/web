import { challenge } from "./turnstile.js";
import { tabSession } from "./tab-session.mjs";
import { selected, toggleTechnology } from "./technologies.mjs";
import { emailAction } from "../../server/project-info.mjs";
import {
  chatContext,
  addressRequest,
  acknowledge,
  serviceOpening,
} from "../../server/address.mjs";
import { projectFields } from "./preparation.js";
import { asksForProposal } from "./questions.mjs";
const de = document.documentElement.lang === "de",
  lang = de ? "de" : "en";
const type =
  new URLSearchParams(location.search).get("type") === "developer"
    ? "developer"
    : "company";
const t = (s) => s.split("|")[de ? 0 : 1] ?? s;
const $ = (id) => document.getElementById(id);
const panel = $("panel"),
  thread = $("thread"),
  composer = $("compose"),
  text = composer.querySelector("textarea");
text.id ||= "project-message";
const defaultPlaceholder = text.placeholder;
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const fmt = new Intl.DateTimeFormat(de ? "de-DE" : "en-GB", {
  dateStyle: "full",
  timeStyle: "short",
});
let token = /^#[a-f0-9]{64}$/.test(location.hash) ? location.hash.slice(1) : "";
let info = {},
  host = null,
  website = "",
  intro = null,
  pending = false;
let contact = {},
  session = "",
  turns = [],
  reply = null,
  prompt = "",
  busy = false;
const tab = tabSession(lang, type);
let verifiedRequest = "";
let expires = 0;
let expiryTimer;
function setExpiry(time) {
  clearTimeout(expiryTimer);
  expires = time;
  expiryTimer = setTimeout(
    () => {
      tab.clear();
      expires = 0;
    },
    Math.max(0, time - Date.now()),
  );
}
function checkpoint() {
  if (!session || !expires) return;
  tab.save({
    verifiedRequest,
    session,
    expires,
    token,
    turns,
    info,
    website,
    intro,
    reply,
    draft: text.value,
  });
}
async function restore(state) {
  // Never render stored project or contact data until the server verifies the session.
  const verified = await api("project-session", {
    session: state.session,
  }).catch((error) => {
    if (error !== 401)
      button(t("Erneut versuchen|Try again"), () => {
        panel.replaceChildren();
        return restore(state);
      });
    throw error;
  });
  verifiedRequest = state.verifiedRequest ?? "";
  session = state.session;
  setExpiry(state.expires);
  contact = verified.contact;
  token = state.token;
  turns = state.turns;
  info = state.info;
  website = state.website;
  intro = state.intro;
  reply = state.reply;
  text.value = state.draft;
  chat();
  text.dispatchEvent(new Event("input"));
}
$("language").search = "?type=" + type;
function add(tag, value = "", parent = panel) {
  const node = document.createElement(tag);
  node.textContent = value;
  parent.append(node);
  return node;
}
function button(label, fn, css = "", parent = panel) {
  const b = add("button", label, parent);
  b.type = "button";
  b.className = css;
  b.onclick = () => run(fn);
  return b;
}
function field(form, label, name, kind, max, value = "") {
  const wrap = add("label", label, form);
  const item = add(kind === "textarea" ? "textarea" : "input", "", wrap);
  if (kind !== "textarea") item.type = kind;
  item.name = name;
  item.required = true;
  item.maxLength = max;
  item.value = value;
  return item;
}
function select(form, label, name, options) {
  const input = add("select", "", add("label", label, form));
  input.name = name;
  input.required = true;
  for (const [key, value] of options)
    add("option", t(value), input).value = key;
  return input;
}
function submit(form, label, fn) {
  const b = add("button", label, form);
  b.type = "submit";
  b.className = "primary";
  form.onsubmit = (e) => {
    e.preventDefault();
    run(() => fn(Object.fromEntries(new FormData(form))));
  };
}
async function api(action, body = {}) {
  const response = await fetch("/api/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ lang, type, session, ...body }),
    signal: AbortSignal.timeout(45000),
  });
  if (!response.ok) throw response.status;
  return response.json();
}
async function run(fn) {
  if (busy) return;
  busy = true;
  $("message").textContent = t("Einen Moment …|One moment…");
  $("tools").open = false;
  const buttons = document.querySelectorAll("#project button");
  buttons.forEach((b) => (b.disabled = true));
  try {
    await fn();
    $("message").textContent = "";
  } catch (e) {
    if (e === 401) identify(contact);
    $("message").textContent =
      {
        400: t("Bitte die Angaben prüfen.|Please check your details."),
        401: t(
          "Ihre Sitzung ist abgelaufen. Fordern Sie einen neuen persönlichen Link an.|Your session has expired. Request a new private link to continue.",
        ),
        403: t(
          "Dieser Link ist ungültig. Bitte einen neuen Link anfordern.|Invalid link. Please request a new one.",
        ),
        404: t(
          "Dieser Link ist abgelaufen oder gehört zu einer anderen Adresse.|The link has expired or belongs to another email address.",
        ),
        409: t(
          "Dieser Termin ist inzwischen belegt. Bitte einen anderen wählen.|This time has been taken. Please choose another.",
        ),
        410: t(
          "Dieser Link ist abgelaufen oder wurde schon verwendet. Wählen Sie „Persönlichen Link anfordern“, um eine neue E-Mail zu erhalten.|This link has expired or was already used. Select “Email me a private link” to get a new one.",
        ),
        422: t(
          "Die Sicherheitsprüfung ist fehlgeschlagen. Bitte versuchen Sie es erneut.|The security check failed. Please try again.",
        ),
        429: t("Bitte versuchen Sie es später erneut.|Please try again later."),
      }[e] ||
      t(
        "Wir konnten den Vorgang nicht bestätigen. Falls Sie gerade einen Termin bestätigt haben, prüfen Sie vor einem erneuten Versuch Ihr Postfach.|We couldn’t confirm the result. If you just booked a call, check your inbox before trying again.",
      );
    $("message").focus();
  } finally {
    busy = false;
    buttons.forEach((b) => (b.disabled = false));
  }
}
function clear() {
  panel.replaceChildren();
  $("replies").replaceChildren();
  $("context-actions").replaceChildren();
  $("message").textContent = "";
  $("dock").hidden = true;
  $("tools").hidden = !session;
  $("forget").hidden = !token;
  $("download").hidden = !turns.length;
}
function reveal(node) {
  requestAnimationFrame(() => {
    if (node === $("dock")) {
      if (node.getBoundingClientRect().bottom > innerHeight)
        node.scrollIntoView({ block: "end" });
    } else node.scrollIntoView({ block: "start" });
  });
}
function identify(values = {}) {
  tab.clear();
  verifiedRequest = "";
  session = "";
  expires = 0;
  pending = false;
  text.value = "";
  text.style.height = "";

  clear();
  thread.replaceChildren();
  add(
    "h2",
    token
      ? t("Schön, dass Sie wieder da sind!|Welcome back!")
      : t(
          "Hallo! Schön, dass Sie mit uns sprechen möchten.|Hello! We’re glad you’d like to speak with us.",
        ),
  );
  add(
    "p",
    token
      ? t(
          "Bitte verwenden Sie die E-Mail-Adresse, mit der Sie das Gespräch gespeichert haben.|Use the email address you saved the conversation with.",
        )
      : type === "company"
        ? t(
            "Damit wir uns auf das Gespräch vorbereiten können, fragen wir kurz nach Ihrer Software und der Unterstützung, die Sie brauchen. Technische Fragen können Sie überspringen.|To prepare for the call, we’ll ask a few questions about your software and the support you need. You can skip technical questions.",
          )
        : t(
            "Damit wir uns auf das Gespräch vorbereiten können, fragen wir kurz nach Ihrem Kundenprojekt, den eingesetzten Technologien und Ihrem Anliegen. Technische Fragen können Sie überspringen.|To prepare for the call, we’ll ask about your client project, the technologies involved and what you need. You can skip technical questions.",
          ),
  );
  if (!token)
    add(
      "p",
      t(
        "Sie können jederzeit einen Termin für das 20-minütige Gespräch wählen. Mit wem dürfen wir sprechen?|You can choose a time for your 20-minute call whenever you’re ready. Who are we speaking with?",
      ),
    );
  const f = add("form"),
    group = add("div", "", f);
  group.className = "fields";
  field(
    group,
    t("Ihr Name|Your name"),
    "name",
    "text",
    120,
    values.name,
  ).autocomplete = "name";
  field(
    group,
    t("Unternehmen oder Geschäftsname|Company or trading name"),
    "company",
    "text",
    160,
    values.company,
  ).autocomplete = "organization";
  field(
    f,
    t("Geschäftliche E-Mail|Work email"),
    "email",
    "email",
    254,
    values.email,
  ).autocomplete = "email";
  add(
    "small",
    t(
      "Cloudflare Turnstile prüft die Anfrage auf Spam. Wir schicken Ihnen einen persönlichen Link per E-Mail. Nach der Bestätigung nutzt OpenAI die Domain Ihrer geschäftlichen E-Mail-Adresse, um auf Ihrer Website nach passenden Gesprächsthemen zu suchen. Für die KI-Antworten verarbeitet OpenAI Ihre Nachrichten und optionalen Projektdetails. Dieser Tab merkt sich das Gespräch und Ihre Eingabe für bis zu zwei Stunden. Progwise speichert Ihre Kontaktdaten 30 Tage lang.|Cloudflare Turnstile checks the request for spam. We’ll email you a private link. After verification, OpenAI uses your work email domain to look for relevant topics on your public website. OpenAI uses your messages and optional project details to generate AI replies. This tab remembers the conversation and your draft for up to two hours. Progwise keeps your contact details for 30 days.",
    ),
    f,
  );
  submit(f, t("Persönlichen Link anfordern|Email me a private link"), sendLink);
}
async function sendLink(data) {
  const captcha = await challenge(api, "project-code", $("message"));
  await api("project-code", {
    kind: "contact",
    ...data,
    resume: token,
    captcha,
  });
  clear();
  add("h2", t("Bitte prüfen Sie Ihr Postfach|Check your inbox"));
  const label = emailAction(lang, token);
  add(
    "p",
    de
      ? `Wir haben den Link an ${data.email} geschickt. Klicken Sie in der E-Mail auf „${label}“. Wählen Sie dann im Browser „Gespräch beginnen“.`
      : `We sent an email to ${data.email}. Select “${label}” in the email. Then select “Start conversation” in your browser.`,
  );
  add(
    "p",
    t(
      "Der Link gilt 10 Minuten und kann einmal verwendet werden.|The link works once and expires in 10 minutes.",
    ),
  );
  const links = add("div");
  links.className = "email-actions";
  button(
    t("Link erneut senden|Send another link"),
    () => sendLink(data),
    "link",
    links,
  );
  button(
    t("E-Mail-Adresse ändern|Change email address"),
    () => identify(data),
    "link",
    links,
  );
}
async function openChat(fragment) {
  const match = /^#start=([a-f0-9]{40})\.([a-f0-9]{40})$/.exec(fragment);
  try {
    removeHash();
    if (!match) throw 410;
    // A repeat visit in this tab can use the existing server-verified session.
    // Never persist the code or allow another browser to redeem it twice.
    const existing = tab.loadRequest(match[1]);
    if (existing) return await restore(existing);
    tab.clear();
    const result = await api("confirm", { id: match[1], code: match[2] });
    verifiedRequest = match[1];
    contact = result.contact;
    session = result.session;
    setExpiry(result.expires);
    info = {};
    website = "";
    turns = [];
    reply = null;
    intro = null;
    pending = !result.resume;
    if (result.resume) {
      const saved = await api("resume", { token: result.resume });
      turns = saved.turns;
      info = saved.info ?? {};
      token = result.resume;
      if (turns[0]?.key === "topic") intro = { question: turns[0].question };
      if (chatContext(turns, lang).project.length) {
        const restored = await prepareNote().catch(() => null);
        if (restored?.question)
          reply =
            turns.at(-1)?.key === "continue" && restored.continuation
              ? {
                  ...restored.continuation,
                  stage: restored.stage,
                  brief: restored.brief,
                  focus: restored.focus,
                }
              : restored;
      }
    }
    chat();
    if (pending) void prepareOpening(session);
  } catch (error) {
    identify();
    throw error;
  }
}

function removeHash() {
  $("language").hash = "";
  token = "";
  history.replaceState(null, "", location.pathname + location.search);
}
function message(content, mine = false) {
  const el = add("p", content, thread);
  if (mine) el.className = "mine";
  return el;
}
async function prepareOpening(current) {
  const result = await api("business").catch(() => null);
  if (current !== session || !pending) return;
  pending = false;
  // Never replace a draft, a selected topic, or an active booking form.
  if (
    turns.length ||
    text.value ||
    $("dock").hidden ||
    busy ||
    $("replies").contains(document.activeElement)
  )
    return;
  if (!result?.question) return;
  intro = result;
  website = new URL(result.source).origin;
  chat();
}
function generalOpening() {
  pending = false;
  intro = null;
  website = "";
  chat();
}
const start = serviceOpening(type, lang);
function opening() {
  return intro?.question ?? start.question;
}
function brief() {
  return (
    reply?.brief ||
    chatContext(turns, lang)
      .project.map((x) => x.answer)
      .filter(Boolean)
      .join(" ")
  );
}
function chat() {
  checkpoint();
  clear();
  thread.replaceChildren();
  message(t("Hallo |Hi ") + contact.name.split(/\s+/)[0] + "! " + opening());
  if (
    intro?.source &&
    URL.canParse(intro.source) &&
    new URL(intro.source).protocol === "https:"
  ) {
    const source = add(
      "a",
      t("Quelle · |Source · ") + new URL(intro.source).hostname,
      thread,
    );
    source.href = intro.source;
    source.target = "_blank";
    source.rel = "noopener noreferrer";
    source.className = "muted";
  }
  for (const [i, turn] of turns.entries()) {
    if ((i || turn.question !== opening()) && turn.question)
      message(turn.question);
    if (turn.answer) message(turn.answer, true);
  }
  prompt =
    reply?.question ||
    (turns.length
      ? t("Was ist noch offen?|What else would you like to explore?")
      : opening());
  if (turns.length) message(prompt);
  $("dock").hidden = false;
  $("save").hidden = !turns.length;
  const choices =
    reply?.choices ??
    (!turns.length && intro?.choices ? intro.choices : null) ??
    (turns.length
      ? [
          t("Was wäre der nächste Schritt?|What do you suggest?"),
          t("Ich habe eine neue Frage|I have another question"),
        ]
      : start.choices);
  text.placeholder = reply?.stackInput
    ? t(
        "Andere oder weitere Technologien eingeben …|Enter other or additional technologies…",
      )
    : defaultPlaceholder;
  if (reply?.stackInput) {
    const hint = add(
      "label",
      t(
        "Mehrere auswählen oder selbst eingeben und mit ↑ senden.|Select multiple technologies or type your own, then send with ↑.",
      ),
      $("replies"),
    );
    hint.htmlFor = text.id;
    hint.className = "muted";
  }
  for (const [i, label] of choices.entries()) {
    if (reply?.technologies?.includes(label)) {
      const option = add("button", label, $("replies"));
      option.type = "button";
      option.onclick = () => {
        text.value = toggleTechnology(text.value, label);
        text.dispatchEvent(new Event("input"));
      };
      option.dataset.technology = label;
      option.setAttribute("aria-controls", text.id);
      continue;
    }
    const tailored = !turns.length && intro?.choices;
    const option = button(
      label,
      tailored && i === choices.length - 1
        ? generalOpening
        : () =>
            answer(
              label,
              i,
              tailored ? "topic" : reply?.information ? "faq" : "chat",
            ),
      "",
      $("replies"),
    );
    if (reply?.stackInput) option.dataset.skipStack = "";
  }
  if (reply?.continuation) {
    const resumeLabel = t(
      "Termin weiter vorbereiten|Continue preparing for the call",
    );
    button(
      resumeLabel,
      () => {
        turns.push({
          key: "continue",
          question: reply.question,
          answer: resumeLabel,
          choice: choices.length,
        });
        reply = {
          ...reply.continuation,
          stage: reply.stage,
          brief: reply.brief,
          focus: reply.focus,
        };
        chat();
      },
      "",
      $("replies"),
    );
  }
  syncTechnologies();
  $("slots").classList.toggle("recommended", !!reply?.ready && !reply?.propose);
  $("offer").classList.toggle("recommended", !!reply?.propose);
  if (
    reply?.ready &&
    type === "developer" &&
    !reply.propose &&
    /workshop/i.test(prompt)
  ) {
    const a = add("a", t("Workshops ansehen|See workshops"), $("replies"));
    a.href = "/workshops/#sessions";
  }
  if (turns.length && !reply?.information && reply?.stage !== "new")
    button(
      t("Repository und Updates ergänzen|Add repository and release details"),
      technical,
      "link",
      $("context-actions"),
    );
  reveal($("dock"));
}
function technical() {
  action(t("Technische Details|Technical details"));
  const f = add("form");
  const fields = projectFields(f, { ...info }, t);
  f.querySelector("details").open = true;
  add(
    "small",
    t(
      "Wir berücksichtigen Ihre Angaben bei den nächsten Fragen. Bei bestehenden Projekten erscheinen sie auch in der Einladung.|Your answers help guide the next questions. For existing projects, they also appear in the invitation.",
    ),
    f,
  );
  submit(f, t("Angaben übernehmen|Apply details"), async () => {
    const values = fields.read();
    if (!values) throw 400;
    info = values;
    if (reply?.stage) {
      const updated = await prepareNote().catch(() => null);
      if (updated?.question) reply = updated;
    }
    chat();
  });
}
function prepareNote() {
  const { informal, project } = chatContext(turns, lang);
  return api("discuss", {
    info,
    informal,
    turns: project.length <= 12 ? project : [project[0], ...project.slice(-11)],
  });
}
async function answer(value, choice = -1, key = "chat") {
  if (!value.trim()) return;
  checkpoint();
  pending = false;
  if (!turns.length && intro) key = "topic";
  const previousBrief = reply?.brief;
  const conversationStage =
    reply?.conversationStage ?? turns.at(-1)?.conversationStage ?? "A";
  turns.push({
    key,
    question: prompt,
    answer: value.trim(),
    choice,
    conversationStage,
  });
  reply = null;
  text.value = "";
  text.style.height = "";
  message(value, true);
  $("replies").replaceChildren();
  $("message").textContent = t("Einen Moment bitte …|One moment, please…");
  reveal($("dock"));
  const { informal, project } = chatContext(turns, lang);
  if (de && addressRequest(value)?.only) {
    reply = {
      ...acknowledge(informal, project.length > 0, type),
      brief: previousBrief,
    };
  } else if (key !== "faq" && asksForProposal(value)) {
    reply = {
      question: t(
        "Gerne. Wir rufen Sie vorab an, um den Umfang zu klären. Was soll auf jeden Fall enthalten sein?|Of course. We’ll call you to clarify the scope before preparing the proposal. What should it cover?",
      ),
      propose: true,
      choices: [
        t("Umsetzung|Implementation"),
        t("Betrieb und Wartung|Operations and maintenance"),
        t("Beides|Both"),
      ],
    };
  } else {
    try {
      reply = await prepareNote();
    } catch (e) {
      if (e === 401) throw e;
      reply = null;
    }
    if (!reply || reply.fallback) {
      reply = {
        question: t(
          "Ich kann gerade nicht antworten. Noch einmal versuchen?|I can’t reply right now. Would you like to try again?",
        ),
        choices: [],
      };
      chat();
      button(
        t("Erneut versuchen|Try again"),
        () => {
          const last = turns.pop();
          reply = null;
          chat();
          prompt = last.question;
          return answer(last.answer, last.choice, last.key);
        },
        "",
        $("replies"),
      );
      return;
    }
  }
  chat();
  if (reply?.showSlots) await slots();
}
composer.onsubmit = (e) => {
  e.preventDefault();
  run(() => answer(text.value));
};
text.onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    composer.requestSubmit();
  }
};
function syncTechnologies() {
  for (const option of $("replies").querySelectorAll("[data-technology]")) {
    const label = option.dataset.technology;
    const active = selected(text.value, label);
    option.setAttribute("aria-pressed", String(active));
    option.textContent = (active ? "✓ " : "") + label;
    option.disabled =
      !active && toggleTechnology(text.value, label).length > text.maxLength;
  }
  for (const option of $("replies").querySelectorAll("[data-skip-stack]"))
    option.hidden = !!text.value.trim();
}
text.oninput = () => {
  if (!busy && (!turns.length || reply)) checkpoint();
  syncTechnologies();
  // Keep the original question visible when someone starts typing during lookup.
  pending = false;
  text.style.height = "auto";
  text.style.height = text.scrollHeight + "px";
};
function action(title) {
  pending = false;
  clear();
  add("h2", title);
  button(t("Zurück zum Gespräch|Back to conversation"), chat, "link");
  reveal(panel);
}
function details() {
  add("p", contact.name + " · " + contact.company + " · " + contact.email);
}
function offer() {
  action(t("Schriftliches Angebot anfragen|Request a written proposal"));
  add(
    "p",
    t(
      "Wir besprechen die Details vorab mit Ihnen am Telefon. Die Anfrage an info@progwise.net ist unverbindlich.|We’ll call you before we prepare a proposal. Your request goes to info@progwise.net and does not commission work.",
    ),
  );
  details();
  const f = add("form");
  field(
    f,
    t("Was soll das Angebot umfassen?|What should the proposal cover?"),
    "brief",
    "textarea",
    3500,
    brief().slice(0, 3500),
  ).rows = 5;
  const fields = projectFields(f, { ...info }, t);
  field(
    f,
    t("Telefon mit Ländervorwahl|Phone including country code"),
    "phone",
    "tel",
    40,
  ).autocomplete = "tel";
  const times = [
    "Flexibel|Flexible",
    "Werktags vormittags|Weekday mornings",
    "Werktags nachmittags|Weekday afternoons",
    "Zuerst per E-Mail abstimmen|Arrange by email first",
  ].map(t);
  select(
    f,
    t("Wann erreichen wir Sie? · |When can we reach you? · ") + zone,
    "callback",
    times.map((x) => [x, x]),
  );
  submit(
    f,
    t(
      "Anfrage senden und Rückruf erbitten|Send request and ask for a callback",
    ),
    async (data) => {
      await api("project-submit", {
        kind: "proposal",
        ...data,
        zone,
        info: fields.read(),
      });
      action(
        t(
          "Ihre Angebotsanfrage ist eingegangen.|We received your proposal request.",
        ),
      );
      add(
        "p",
        data.callback === times.at(-1)
          ? t(
              "Wir vereinbaren den Rückruf per E-Mail mit Ihnen.|We’ll email you to arrange a call.",
            )
          : t(
              "Wir rufen Sie an, um die Details für Ihr Angebot zu besprechen.|We’ll call you to discuss the details of your proposal.",
            ),
      );
    },
  );
}
function save() {
  action(t("Später fortsetzen|Save for later"));
  add(
    "p",
    t(
      "Wir speichern Ihre bisherigen Antworten für 30 Tage und schicken den Link zum Fortsetzen an |We’ll save this conversation for 30 days and email a private link to ",
    ) +
      contact.email +
      ".",
  );
  const f = add("form"),
    label = add("label", "", f);
  label.className = "check";
  const check = add("input", "", label);
  check.type = "checkbox";
  label.append(
    t(
      "Nach drei Tagen einmal erinnern, falls ich noch nicht zurück bin.|Remind me once in three days if I haven’t returned.",
    ),
  );
  submit(
    f,
    t("Speichern und Link senden|Save and email me a link"),
    async () => {
      const saved = await api("project-submit", {
        kind: "save",
        info,
        turns,
        reminder: check.checked,
      });
      token = saved.token;
      checkpoint();
      history.replaceState(null, "", "#" + token);
      action(t("Ihr Gespräch ist gespeichert.|Your conversation is saved."));
      add(
        "p",
        de
          ? `Wir haben den Link zum Fortsetzen an ${contact.email} geschickt. Sie können dieses Fenster jetzt schließen.`
          : `We sent a link to ${contact.email} so you can continue later. You can close this window now.`,
      );
    },
  );
}
async function slots() {
  action(t("Wann passt es Ihnen?|What time works for you?"));
  add("p", "20 min · Google Meet · " + zone);
  const result = await api("project-slots");
  const focus = result.focus;
  host = result.host;
  const times = result.slots;
  if (host.presentation === "generic") {
    add("p", t("Sie sprechen mit unserem Team.|You’ll speak with our team."));
  } else if (host.presentation === "single") {
    add(
      "p",
      host.name +
        t(
          " ist Ihr Ansprechpartner für fachliche und technische Fragen.| can discuss both business and technical questions with you.",
        ),
    );
  } else if (turns.length && focus !== "unclear") {
    const label =
      focus === "business"
        ? t(
            "Für Ihre geschäftlichen Fragen empfehlen wir |For your business questions, we recommend ",
          )
        : focus === "technical"
          ? t(
              "Für die technischen Fragen empfehlen wir |For technical questions, we recommend ",
            )
          : t(
              "Für Ihre fachlichen und technischen Fragen empfehlen wir |For both business and technical questions, we recommend ",
            );
    add("p", label + host.name + ".");
  } else {
    add("p", t("Sie sprechen mit |You’ll speak with ") + host.name + ".");
  }
  if (!times.length) {
    add(
      "p",
      t(
        "In den nächsten 14 Tagen ist kein Termin frei. Bitte schauen Sie später noch einmal nach.|There are no openings in the next 14 days. Please check again later.",
      ),
    );
    if (turns.length)
      button(t("Später fortsetzen|Save for later"), save, "link");
    return;
  }
  const list = add("div");
  let i = 0;
  function more() {
    for (const start of times.slice(i, i + 3))
      button(fmt.format(start), () => book(start), "", list);
    i += 3;
    show.hidden = i >= times.length;
  }
  const show = button(t("Weitere Termine|More times"), more, "link");
  more();
  reveal(panel);
}
function book(start) {
  action(fmt.format(start));
  add("p", host.name + " · Google Meet · " + zone + " · 20 min");
  details();
  const f = add("form");
  const row = add("div", "", f);
  row.className = "fields";
  const project = select(row, t("Projekt|Project"), "project", [
    ["", "Bitte auswählen|Select"],
    ["existing", "Bestehende Software|Existing software"],
    ["new", "Neues Projekt|New project"],
    ["migration", "Migration auf einen neuen Stack|Migration to a new stack"],
  ]);
  if (["new", "existing", "migration"].includes(reply?.stage))
    project.value = reply.stage;
  select(row, t("Gesprächssprache|Call language"), "callLanguage", [
    ["de", "Deutsch|German"],
    ["en", "Englisch|English"],
  ]).value = lang;
  const fields = projectFields(f, { ...info }, t);
  const note = add(
    "small",
    t(
      "Ausgewählte Projektdetails erscheinen in der Einladung.|Selected project details appear in the invitation.",
    ),
    f,
  );
  project.onchange = () => {
    note.hidden = !["existing", "migration"].includes(project.value);
    fields.show(!note.hidden);
  };
  project.onchange();
  const url = field(
    f,
    t("Website oder Portfolio|Website or portfolio"),
    "website",
    "url",
    300,
  );
  url.value = website;
  url.placeholder = "https://";
  url.autocomplete = "url";
  field(
    f,
    t("Ihr Ziel für den Termin|Your goal for the call"),
    "goal",
    "textarea",
    900,
    brief().slice(0, 900),
  ).rows = 4;
  add(
    "small",
    t(
      "Dieser Text erscheint in der Kalendereinladung. Erst mit „Termin bestätigen“ buchen Sie den Termin.|This text will appear in the invitation. Select “Confirm booking” to reserve your time.",
    ),
    f,
  );
  submit(f, t("Termin bestätigen|Confirm booking"), async (data) => {
    const result = await api("project-book", {
      ...data,
      start,
      host: host.id,
      info: fields.read(),
    });
    action(t("Der Termin ist bestätigt.|Your appointment is confirmed."));
    add("p", fmt.format(result.start) + " · " + zone);
    add(
      "p",
      t(
        "Sie erhalten die Kalendereinladung per E-Mail. Dort finden Sie den Google-Meet-Link und können den Termin verschieben oder absagen.|We’ll email you a calendar invitation with the Google Meet link and a link to reschedule or cancel.",
      ),
    );
    const link = add("a", t("Verschieben oder absagen|Reschedule or cancel"));
    link.href =
      (data.callLanguage === "de" ? "/de" : "") + "/book/#" + result.secret;
  });
  button(t("Andere Zeit wählen|Choose another time"), slots, "link");
}
$("slots").onclick = () => run(slots);
$("offer").onclick = () => run(offer);
$("save").onclick = () => run(save);
$("edit").onclick = () => {
  $("tools").open = false;
  if (token) removeHash();
  identify(contact);
};
$("forget").onclick = () =>
  run(async () => {
    if (!confirm(t("Gespeicherten Stand löschen?|Delete this saved snapshot?")))
      return;
    await api("forget", { token });
    removeHash();
    text.value = "";
    turns = [];
    info = {};
    website = "";
    intro = null;
    pending = false;
    reply = null;
    chat();
  });
$("download").onclick = () => {
  const link = document.createElement("a");
  const notes = turns
    .map((x) => x.question + "\n" + x.answer)
    .concat(reply?.question || "")
    .join("\n\n");
  link.href = URL.createObjectURL(
    new Blob([notes], { type: "text/plain;charset=utf-8" }),
  );
  link.download = "progwise.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
// Email links opened in the waiting tab can change only the fragment.
// Start a clean page lifecycle even if another form action is in progress.
window.addEventListener("hashchange", () => {
  if (location.hash.startsWith("#start=")) location.reload();
});
if (location.hash.startsWith("#start=")) {
  // Opening or previewing an email link must never redeem it.
  const fragment = location.hash;
  $("language").hash = fragment;
  add("h2", t("Willkommen!|Welcome!"));
  add(
    "p",
    type === "company"
      ? t(
          "Bereiten wir gemeinsam Ihren Termin vor. Wir fragen kurz nach Ihrer Software und was Sie verändern möchten.|Let’s prepare for your call. We’ll ask about your software and what you’d like to change.",
        )
      : t(
          "Bereiten wir gemeinsam Ihren Termin vor. Wir fragen kurz nach Ihrem Kundenprojekt und wo Sie Unterstützung brauchen.|Let’s prepare for your call. We’ll ask about your client project and where you need support.",
        ),
  );
  add(
    "p",
    t(
      "Mit „Gespräch beginnen“ bestätigen Sie Ihre E-Mail-Adresse. Einen Termin wählen Sie später.|Selecting “Start conversation” confirms your email address. You’ll choose a time later.",
    ),
  );
  button(
    t("Gespräch beginnen|Start conversation"),
    () => openChat(fragment),
    "primary",
  );
} else {
  const state = tab.load(token);
  if (state) run(() => restore(state));
  else identify();
}
