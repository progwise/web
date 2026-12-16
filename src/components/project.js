import {
  chatContext,
  addressRequest,
  acknowledge,
} from "../../server/address.mjs";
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
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const fmt = new Intl.DateTimeFormat(de ? "de-DE" : "en-GB", {
  dateStyle: "full",
  timeStyle: "short",
});
let token = /^#[a-f0-9]{64}$/.test(location.hash) ? location.hash.slice(1) : "";
let contact = {},
  session = "",
  turns = [],
  reply = null,
  prompt = "",
  busy = false;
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
          "Bitte die E-Mail-Adresse erneut bestätigen.|Please verify your email again.",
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
          "Dieser Link ist abgelaufen oder wurde schon verwendet. Bitte einen neuen Link anfordern.|This link has expired or was already used. Please request a new one.",
        ),
        429: t(
          "Bitte in 15 Minuten erneut versuchen.|Please try again in 15 minutes.",
        ),
      }[e] ||
      t(
        "Keine Bestätigung erhalten. Bitte den Posteingang prüfen.|We couldn’t confirm the result. Please check your email.",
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
  session = "";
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
            "Im Chat geht es um Ihr Projekt und darum, was Sie erreichen möchten. So können wir uns auf die Fragen vorbereiten, die Ihnen wichtig sind.|Tell us about your project and what you’d like to achieve. That way, we can prepare for the questions that matter to you.",
          )
        : t(
            "Im Chat geht es darum, wie Sie in Kundenprojekten arbeiten und was Sie ändern möchten. So können wir uns auf Ihre konkrete Situation vorbereiten.|Tell us how you work on client projects and what you’d like to change. That helps us prepare for your particular situation.",
          ),
  );
  if (!token)
    add(
      "p",
      t(
        "Im Chat können Sie jederzeit einen Termin für das 20-minütige Gespräch wählen. Mit wem dürfen wir sprechen?|You can pick a time for your 20-minute call at any point in the chat. Who are we speaking with?",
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
      "Den persönlichen Link zum Chat erhalten Sie per E-Mail. OpenAI verarbeitet Ihre Chatnachrichten und erstellt die Antworten mit KI. Ihre Kontaktdaten bleiben 30 Tage bei Progwise.|We’ll email you a private chat link. OpenAI processes your chat messages to generate AI replies. Progwise keeps your contact details for 30 days.",
    ),
    f,
  );
  const startLabel = token
    ? t("Gespräch fortsetzen|Resume conversation")
    : t("Link zum Chat anfordern|Email me the chat link");
  submit(f, startLabel, async (data) => {
    await sendLink(data);
  });
}
async function sendLink(data) {
  await api("project-code", { kind: "contact", ...data, resume: token });
  clear();
  add("h2", t("Fast geschafft!|You’re almost there!"));
  add(
    "p",
    t("Wir haben einen persönlichen Link an |We sent a private link to ") +
      data.email +
      t(
        " geschickt. Ein Klick in der E-Mail öffnet den Chat. Der Link gilt 10 Minuten.|. Click it to open the chat. The link expires in 10 minutes.",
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
  removeHash();
  // A preloaded email preview must not redeem the link before the tab is visible.
  if (document.visibilityState === "hidden")
    await new Promise((resolve) =>
      document.addEventListener("visibilitychange", resolve, { once: true }),
    );
  try {
    if (!match) throw 410;
    const result = await api("confirm", { id: match[1], code: match[2] });
    contact = result.contact;
    session = result.session;
    if (result.resume) {
      const saved = await api("resume", { token: result.resume });
      turns = saved.turns;
      token = result.resume;
    }
    chat();
  } catch (error) {
    identify();
    throw error;
  }
}

function removeHash() {
  token = "";
  history.replaceState(null, "", location.pathname + location.search);
}
function message(content, mine = false) {
  const el = add("p", content, thread);
  if (mine) el.className = "mine";
  return el;
}
function opening() {
  return t(
    "Was müsste bei Ihrem Gespräch mit uns herauskommen, damit sich die Zeit für Sie gelohnt hat?|What would make your call with us time well spent?",
  );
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
  clear();
  thread.replaceChildren();
  message(t("Hallo |Hi ") + contact.name.split(/\s+/)[0] + "! " + opening());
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
    (turns.length
      ? [
          t("Was wäre der nächste Schritt?|What do you suggest?"),
          t("Ich habe eine neue Frage|I have another question"),
        ]
      : (type === "company"
          ? [
              "Einen ersten Schritt fürs Projekt finden|Find a first step for our project",
              "Unabhängiger vom Anbieter werden|Rely less on our supplier",
              "Klären, wie Änderungen schneller gehen|Find out how to make changes faster",
            ]
          : [
              "KI sinnvoll ins Team einbinden|Find a role for AI in our team",
              "Eine Projektübernahme planen|Plan a client project handover",
              "Lücken im Review finden|Spot gaps in our code reviews",
            ]
        ).map(t));
  for (const [i, label] of choices.slice(0, 3).entries())
    button(label, () => answer(label, i), "", $("replies"));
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
  reveal($("dock"));
}
async function answer(value, choice = -1) {
  if (!value.trim()) return;
  const previousBrief = reply?.brief;
  turns.push({ key: "chat", question: prompt, answer: value.trim(), choice });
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
      ...acknowledge(informal, project.length > 0),
      brief: previousBrief,
    };
  } else if (asksForProposal(value)) {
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
      reply = await api("discuss", {
        informal,
        turns:
          project.length <= 12 ? project : [project[0], ...project.slice(-11)],
      });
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
          return answer(last.answer, last.choice);
        },
        "",
        $("replies"),
      );
      return;
    }
  }
  chat();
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
text.oninput = () => {
  text.style.height = "auto";
  text.style.height = text.scrollHeight + "px";
};
function action(title) {
  clear();
  add("h2", title);
  button(t("Zurück zum Chat|Back to chat"), chat, "link");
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
    t("Rückruf · |Callback · ") + zone,
    "callback",
    times.map((x) => [x, x]),
  );
  submit(
    f,
    t(
      "Anfrage senden und Rückruf erbitten|Send request and ask for a callback",
    ),
    async (data) => {
      await api("project-submit", { kind: "proposal", ...data, zone });
      action(
        t(
          "Danke! Wir melden uns persönlich bei Ihnen.|Thank you! We’ll be in touch.",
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
      "Wir speichern diesen Stand für 30 Tage und senden den persönlichen Link an |We’ll save this conversation for 30 days and email a private link to ",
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
  submit(f, t("Link senden|Email my link"), async () => {
    const saved = await api("project-submit", {
      kind: "save",
      turns,
      reminder: check.checked,
    });
    token = saved.token;
    history.replaceState(null, "", "#" + token);
    action(
      t("Gespeichert. Der Link ist unterwegs.|Saved. Your link is on its way."),
    );
  });
}
async function slots() {
  action(t("20 Minuten mit uns|20 minutes with us"));
  add("p", "Google Meet · " + zone);
  const { slots: times } = await api("slots");
  if (!times.length) {
    add(
      "p",
      t("Gerade ist kein Termin frei.|There are no free times right now."),
    );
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
  add("p", "Google Meet · " + zone + " · 20 min");
  details();
  const f = add("form");
  const row = add("div", "", f);
  row.className = "fields";
  select(row, t("Projekt|Project"), "project", [
    ["", "Bitte auswählen|Select"],
    ["existing", "Bestehende Software|Existing software"],
    ["new", "Neues Projekt|New project"],
  ]);
  select(row, t("Gesprächssprache|Call language"), "callLanguage", [
    ["de", "Deutsch|German"],
    ["en", "Englisch|English"],
  ]).value = lang;
  const url = field(
    f,
    t("Website oder Portfolio|Website or portfolio"),
    "website",
    "url",
    300,
  );
  url.placeholder = "https://";
  url.autocomplete = "url";
  field(
    f,
    t("Text für die Einladung|Text for the invitation"),
    "goal",
    "textarea",
    900,
    brief().slice(0, 900),
  ).rows = 4;
  submit(f, t("Termin bestätigen|Confirm booking"), async (data) => {
    const result = await api("project-book", { ...data, start });
    action(t("Der Termin ist bestätigt.|Your appointment is confirmed."));
    add("p", fmt.format(result.start) + " · " + zone);
    add(
      "p",
      t(
        "Die Einladung mit dem Google-Meet-Link kommt per E-Mail.|Your invitation with the Google Meet link will arrive by email.",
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
  identify(contact);
};
$("forget").onclick = () =>
  run(async () => {
    if (!confirm(t("Gespeicherten Stand löschen?|Delete this saved snapshot?")))
      return;
    await api("forget", { token });
    removeHash();
    turns = [];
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
if (location.hash.startsWith("#start=")) run(() => openChat(location.hash));
else identify();
