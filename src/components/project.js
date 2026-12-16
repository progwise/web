import { flow, asksForProposal } from "./questions.mjs";
const de = document.documentElement.lang === "de",
  lang = de ? "de" : "en";
const t = (s) => s.split("|")[de ? 0 : 1] ?? s;
const $ = (id) => document.getElementById(id);
const panel = $("panel");
const type =
  new URLSearchParams(location.search).get("type") === "developer"
    ? "developer"
    : "company";
const booking = (de ? "/de" : "") + "/book/?type=" + type;
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const fmt = new Intl.DateTimeFormat(de ? "de-DE" : "en-GB", {
  dateStyle: "full",
  timeStyle: "short",
});
let turns = [],
  extra = [],
  token = /^#[a-f0-9]{64}$/.test(location.hash) ? location.hash.slice(1) : "",
  ai = false,
  reply = null,
  completed = false,
  busy = false;
$("language").search = "?type=" + type;
$("audience").textContent =
  type === "company"
    ? t("Für Unternehmen|For companies")
    : t("Für Entwickler und Agenturen|For developers and agencies");
function add(tag, text = "", parent = panel) {
  const item = document.createElement(tag);
  item.textContent = text;
  parent.append(item);
  return item;
}
function button(label, fn, css = "", parent = panel) {
  const item = add("button", label, parent);
  item.type = "button";
  item.className = css;
  item.onclick = fn;
  return item;
}
function heading(text) {
  const h = add("h2", text);
  h.tabIndex = -1;
  h.focus({ preventScroll: true });
  if (
    h.getBoundingClientRect().top < 0 ||
    h.getBoundingClientRect().top > innerHeight * 0.6
  )
    h.scrollIntoView({ block: "start" });
}
function input(parent, label, name, kind, max, initial = "") {
  const wrap = add("label", label, parent);
  const item = add(kind === "textarea" ? kind : "input", "", wrap);
  if (kind !== "textarea") item.type = kind;
  item.name = name;
  item.maxLength = max;
  item.required = true;
  item.value = initial;
  return item;
}
function submit(parent, label, fn) {
  const b = add("button", label, parent);
  b.type = "submit";
  b.className = "primary";
  parent.onsubmit = (e) => {
    e.preventDefault();
    run(() => fn(Object.fromEntries(new FormData(parent))));
  };
}
async function api(action, body = {}) {
  const response = await fetch("/api/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw response.status;
  return response.json();
}
async function run(fn) {
  if (busy) return;
  busy = true;
  $("message").textContent = t("Einen Moment bitte …|One moment…");
  $("panel").inert = true;
  $("project").querySelector("aside").inert = true;
  try {
    await fn();
    if ($("message").textContent === t("Einen Moment bitte …|One moment…"))
      $("message").textContent = "";
  } catch (e) {
    $("message").textContent =
      {
        400: t(
          "Bitte prüfen Sie Ihre Angaben und die Telefonnummer.|Please check your details and phone number.",
        ),
        403: t(
          "Der Code stimmt nicht. Bitte prüfen Sie Ihre E-Mail.|Incorrect code. Check your email.",
        ),
        404: t(
          "Dieser Link ist nicht mehr gültig.|This link is no longer valid.",
        ),
        410: t(
          "Bitte fordern Sie einen neuen Code an.|Please request a new code.",
        ),
        429: t(
          "Bitte versuchen Sie es in 15 Minuten erneut.|Please try again in 15 minutes.",
        ),
      }[e] ||
      t(
        "Der Vorgang konnte nicht bestätigt werden. Bitte prüfen Sie Ihre E-Mails.|We couldn’t confirm the result. Please check your email.",
      );
  } finally {
    busy = false;
    $("panel").inert = false;
    $("project").querySelector("aside").inert = false;
    if (!$("message").textContent)
      panel.querySelector("h2")?.focus({ preventScroll: true });
    if ($("message").textContent) $("message").focus();
  }
}
const facts = () =>
  Object.fromEntries(
    [
      { key: "who", choice: type === "company" ? 0 : 1 },
      ...turns,
      ...extra,
    ].map((x) => [x.key, x.choice]),
  );
const transcript = (list) =>
  list
    .filter((x) => x.answer)
    .map((x) => x.question + "\n" + x.answer)
    .join("\n\n");
function brief() {
  return (
    reply?.brief ||
    turns
      .filter((x) => x.answer)
      .map((x) => x.answer)
      .join(" ")
  );
}
function reset(next) {
  panel.replaceChildren();
  $("message").textContent = "";
  $("mode").textContent =
    next === "talk"
      ? ai
        ? t(
            "KI-Assistent · OpenAI GPT-4.1 mini|AI assistant · OpenAI GPT-4.1 mini",
          )
        : t("Geführtes Gespräch ohne KI|Guided conversation without AI")
      : "";
  $("talk").hidden =
    next === "talk" || next === "resume" || (next === "review" && completed);
  $("save").hidden = (!turns.length && !extra.length) || next === "save";
  $("offer").hidden = next === "offer" || next === "review";
  $("slots").hidden = next === "slots";
  $("forget").hidden = !token;
  $("notes").hidden = !turns.length;
  $("history").replaceChildren();
  turns.forEach((turn, i) => {
    add(
      "p",
      turn.question + "\n" + (turn.answer || t("Übersprungen|Skipped")),
      $("history"),
    );
    button(
      t("Ab hier ändern|Change from here"),
      () => {
        turns = turns.slice(0, i);
        extra = [];
        reply = null;
        $("notes").open = false;
        run(continueTalk);
      },
      "link",
      $("history"),
    );
  });
  if (turns.length)
    button(
      t("Antworten herunterladen|Download answers"),
      () => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(
          new Blob([transcript(turns)], { type: "text/plain;charset=utf-8" }),
        );
        a.download = "progwise.txt";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      },
      "link",
      $("history"),
    );
}
function ask(q, proposal = false) {
  const title = q.dynamic ? q.title : t(q.title);
  heading(title);
  if (q.hint) add("p", t(q.hint));
  function answer(value, choice) {
    const dest = proposal ? extra : turns;
    dest.push({ question: title, key: q.key, choice, answer: value });
    if (proposal) return offer();
    extra = [];
    reply = null;
    run(continueTalk);
  }
  q.choices.forEach((c, i) =>
    button(q.dynamic ? c : t(c), () => answer(q.dynamic ? c : t(c), i)),
  );
  const custom = add("details");
  add("summary", t("Eigene Antwort schreiben|Write my own reply"), custom);
  const form = add("form", "", custom);
  const area = input(
    form,
    t(
      "Bitte keine persönlichen oder vertraulichen Angaben.|Leave out personal or confidential details.",
    ),
    "answer",
    "textarea",
    500,
  );
  add("button", t("Antwort senden|Send reply"), form);
  form.onsubmit = (e) => {
    e.preventDefault();
    if (area.value.trim()) answer(area.value.trim(), -1);
  };
  const dest = proposal ? extra : turns;
  if (dest.length)
    button(
      t("Zurück|Back"),
      () => {
        dest.pop();
        if (proposal) return offer();
        extra = [];
        reply = null;
        run(continueTalk);
      },
      "link",
    );
  button(t("Überspringen|Skip"), () => answer("", -1), "link");
  if (proposal)
    button(
      t("Direkt zum Rückruf|Go to callback details"),
      proposalForm,
      "link",
    );
  else if (turns.length)
    button(t("Zwischenstand ansehen|Review so far"), review, "link");
}
function review() {
  reset("review");
  heading(t("Ihr nächster Schritt|Your next step"));
  add("p", brief());
  add(
    "p",
    reply?.suggestion ||
      t("Was möchten Sie jetzt tun?|What would you like to do now?"),
  );
  if (reply?.propose) {
    add(
      "p",
      t(
        "Möchten Sie ein schriftliches Angebot? Michael ruft Sie vorher persönlich an.|Would you like a written proposal? Michael will call you first to clarify the details.",
      ),
    );
    button(
      t("Ja, Anfrage vorbereiten|Yes, prepare my request"),
      offer,
      "primary",
    );
  }
  button(
    t("20 Minuten mit Michael sprechen|Talk to Michael for 20 minutes"),
    () => run(slots),
  );
  if (!reply?.propose)
    button(
      t("Schriftliches Angebot anfragen|Request a written proposal"),
      offer,
    );
  if (reply?.propose && turns.length < 6)
    button(
      t("Erst weiter besprechen|Keep exploring first"),
      () => {
        reply = null;
        talk();
      },
      "link",
    );
  const a = add("a", t("Workshops ansehen|Explore workshops"));
  a.href = "/workshops/#sessions";
}
function talk() {
  completed = false;
  reset("talk");
  if (!turns.length)
    add(
      "p",
      ai
        ? t(
            "Ihre Antworten werden von OpenAI verarbeitet. Bitte keine persönlichen oder vertraulichen Daten eingeben.|OpenAI processes your answers. Leave out personal and confidential details.",
          )
        : t(
            "Wählen Sie eine Antwort oder schreiben Sie selbst.|Choose a reply or write your own.",
          ),
    );
  else if (turns.at(-1).answer)
    add("p", t("Sie · |You · ") + turns.at(-1).answer);
  if (ai)
    button(
      t("Ohne KI fortfahren|Continue without AI"),
      () => {
        ai = false;
        reply = null;
        talk();
      },
      "link",
    );
  if (reply) {
    if (reply.ready || reply.propose || turns.length >= 6) {
      completed = true;
      return review();
    }
    return ask({
      dynamic: true,
      title: reply.question,
      choices: reply.choices,
      key: "followup",
    });
  }
  const next = flow(facts(), false).find(
    (q) => !turns.some((x) => x.key === q.key),
  );
  if (!next || turns.length >= 12) {
    completed = true;
    return review();
  }
  if (next.key === "why") next.hint = "";
  ask(next);
}
async function continueTalk() {
  const last = turns.at(-1);
  if (last?.choice === -1 && asksForProposal(last.answer)) {
    reply = {
      propose: true,
      ready: true,
      suggestion: t(
        "Sie können den Umfang jetzt eingrenzen oder offene Fragen für den Rückruf lassen.|You can outline the scope now or leave open questions for the callback.",
      ),
    };
    return talk();
  }
  if (ai && turns.length >= 3 && turns.length <= 6 && !reply) {
    $("message").textContent = t(
      "Die KI liest Ihre Antworten …|The AI is reading your answers…",
    );
    try {
      reply = await api("discuss", { turns, lang, type });
    } catch {
      reply = null;
    }
    if (!reply || reply.fallback) {
      ai = false;
      reply = null;
      talk();
      $("message").textContent = t(
        "KI gerade nicht verfügbar. Sie können ohne KI fortfahren.|AI is unavailable. You can continue without it.",
      );
      return;
    }
  }
  talk();
}
function offer() {
  reset("offer");
  const next = flow(facts(), true).find(
    (q) => !extra.some((x) => x.key === q.key),
  );
  if (next) ask(next, true);
  else proposalForm();
}
function proposalForm() {
  reset("offer");
  heading(t("Ihre Anfrage an Michael Vogt|Your request to Michael Vogt"));
  add(
    "p",
    t(
      "Michael ruft Sie vor der Angebotserstellung persönlich an. Nur die folgenden Angaben gehen an info@progwise.net. Sie erteilen keinen Auftrag.|Michael will call you personally before preparing an offer. Only the details below go to info@progwise.net. This does not commission any work.",
    ),
  );
  const f = add("form");
  const note = input(
    f,
    t("Anfrage prüfen und bearbeiten|Review and edit your request"),
    "brief",
    "textarea",
    3500,
    [brief(), transcript(extra)].filter(Boolean).join("\n\n"),
  );
  note.rows = 9;
  if (note.value.length > 3500) {
    add(
      "p",
      t(
        "Bitte kürzen Sie die Anfrage auf 3500 Zeichen.|Please shorten the request to 3500 characters.",
      ),
      f,
    );
    note.setCustomValidity(t("Bitte kürzen|Please shorten"));
    note.oninput = () =>
      note.setCustomValidity(
        note.value.length > 3500 ? t("Bitte kürzen|Please shorten") : "",
      );
  }
  input(f, t("Name|Name"), "name", "text", 120).autocomplete = "name";
  input(
    f,
    t("Unternehmen oder Geschäftsname|Company or trading name"),
    "company",
    "text",
    160,
  ).autocomplete = "organization";
  input(f, t("E-Mail|Email"), "email", "email", 254).autocomplete = "email";
  const phone = input(
    f,
    t("Telefon mit Ländervorwahl|Phone including country code"),
    "phone",
    "tel",
    40,
  );
  phone.autocomplete = "tel";
  phone.placeholder = "+49 …";
  const label = add(
    "label",
    t("Wann passt ein Rückruf? |Preferred callback time · ") + zone,
    f,
  );
  const select = add("select", "", label);
  select.name = "callback";
  for (const option of [
    "Flexibel|Flexible",
    "Werktags vormittags|Weekday mornings",
    "Werktags nachmittags|Weekday afternoons",
    "Zuerst per E-Mail abstimmen|Arrange by email first",
  ])
    add("option", t(option), select);
  submit(f, t("Bestätigungscode senden|Send verification code"), (data) =>
    verifyRequest({ kind: "proposal", ...data, zone }),
  );
  button(
    t("Zurück zu den Fragen|Back to questions"),
    () => {
      extra.pop();
      offer();
    },
    "link",
  );
}
function save() {
  reset("save");
  heading(t("Später fortsetzen|Continue later"));
  add(
    "p",
    t(
      "Nach der Bestätigung erhalten Sie einen privaten Link zu den bisherigen Antworten. Wir speichern diesen Stand 30 Tage. Neue Antworten speichern Sie bei Bedarf erneut.|After verification you’ll get a private link to your answers. We keep this snapshot for 30 days. Save again to keep new replies.",
    ),
  );
  const f = add("form");
  input(f, t("E-Mail|Email"), "email", "email", 254).autocomplete = "email";
  const label = add("label", "", f);
  const check = add("input", "", label);
  check.type = "checkbox";
  label.append(
    t(
      " Einmal nach drei Tagen erinnern, falls ich noch nicht zurück bin.| Remind me once in three days if I haven’t returned.",
    ),
  );
  submit(f, t("Bestätigungscode senden|Send verification code"), (data) =>
    verifyRequest({
      kind: "save",
      ...data,
      turns: [...turns, ...extra],
      reminder: check.checked,
    }),
  );
}
async function verifyRequest(data) {
  const { id } = await api("project-code", { ...data, type, lang });
  const proposal = data.kind === "proposal";
  const prior = Array.from(panel.children);
  panel.replaceChildren();
  heading(t("E-Mail bestätigen|Verify email"));
  add(
    "p",
    t(
      "Der Code gilt zehn Minuten. Gesendet an |The code expires in ten minutes. Sent to ",
    ) + data.email,
  );
  const f = add("form");
  const code = input(
    f,
    t("Sechsstelliger Code|Six-digit code"),
    "code",
    "text",
    6,
  );
  code.autocomplete = "one-time-code";
  code.inputMode = "numeric";
  code.pattern = "[0-9]{6}";
  submit(
    f,
    proposal
      ? t("Angebot anfragen und Rückruf erbitten|Request proposal and callback")
      : t("Speichern und Link senden|Save and send link"),
    async (fields) => {
      const result = await api("confirm", { id, code: fields.code });
      if (result.token) {
        token = result.token;
        history.replaceState(null, "", "#" + token);
      }
      if (proposal) extra = [];
      reset("done");
      heading(
        proposal
          ? t("Anfrage gesendet|Request sent")
          : t("Gespräch gespeichert|Conversation saved"),
      );
      add(
        "p",
        proposal
          ? t(
              "Michael Vogt meldet sich bei Ihnen. Es wurde kein Termin gebucht.|Michael Vogt will contact you. No appointment was booked.",
            )
          : t(
              "Den privaten Link finden Sie in Ihrem Posteingang.|Check your inbox for your private link.",
            ),
      );
    },
  );
  button(
    t(
      "Angaben ändern oder neuen Code anfordern|Edit details or request another code",
    ),
    () => {
      panel.replaceChildren(...prior);
      $("message").textContent = "";
    },
    "link",
  );
}
async function slots() {
  reset("slots");
  heading(t("20 Minuten mit Michael|20 minutes with Michael"));
  add("p", t("Google Meet · Ortszeit |Google Meet · Local time ") + zone);
  const { slots: times } = await api("slots");
  if (!times.length) {
    add(
      "p",
      t(
        "Gerade ist kein Termin frei. Sie können später zurückkommen oder ein Angebot anfragen.|No times available right now. Come back later or request a proposal.",
      ),
    );
    return;
  }
  const list = add("div");
  let index = 0;
  function more() {
    for (const start of times.slice(index, index + 3))
      button(
        fmt.format(start),
        () => {
          try {
            sessionStorage.setItem(
              "project-booking",
              JSON.stringify({
                type,
                start,
                project:
                  facts().stage === 0
                    ? "new"
                    : facts().stage > 0 && facts().stage < 3
                      ? "existing"
                      : "",
                goal: brief().slice(0, 900),
              }),
            );
          } catch {
            location.assign(booking);
            return;
          }
          location.assign(booking + "&from=project");
        },
        "",
        list,
      );
    index += 3;
    show.hidden = index >= times.length;
  }
  const show = button(t("Weitere Termine|More times"), more, "link");
  more();
  add(
    "p",
    t(
      "Im nächsten Schritt prüfen Sie Ihre Angaben und bestätigen den Termin.|You’ll review your details and confirm the appointment in the next step.",
    ),
  );
}
$("slots").onclick = () => run(slots);
$("talk").onclick = talk;
$("save").onclick = save;
$("offer").onclick = offer;
$("forget").onclick = () =>
  run(async () => {
    if (
      !confirm(
        t("Diesen gespeicherten Stand löschen?|Delete this saved snapshot?"),
      )
    )
      return;
    await api("forget", { token });
    token = "";
    history.replaceState(null, "", location.pathname + location.search);
    turns = [];
    extra = [];
    reply = null;
    talk();
    $("message").textContent = t(
      "Gespeicherter Stand gelöscht.|Saved snapshot deleted.",
    );
  });
run(async () => {
  try {
    ai = (await api("advisor")).enabled;
  } catch {
    ai = false;
  }
  talk();
  if (token) {
    const saved = await api("resume", { token });
    if (saved.type !== type || saved.lang !== lang) {
      location.replace(
        (saved.lang === "de" ? "/de" : "") +
          "/project/?type=" +
          saved.type +
          "#" +
          token,
      );
      return;
    }
    const offerKeys = flow({}, true).map((q) => q.key);
    turns = saved.turns.filter((x) => !offerKeys.includes(x.key));
    extra = saved.turns.filter((x) => offerKeys.includes(x.key));
    const canUseAI = ai;
    ai = false;
    reset("resume");
    heading(t("Willkommen zurück|Welcome back"));
    add("p", transcript(saved.turns));
    if (extra.length)
      button(
        t("Angebotsanfrage fortsetzen|Resume proposal request"),
        offer,
        "primary",
      );
    button(t("Ohne KI fortsetzen|Continue without AI"), () => {
      ai = false;
      talk();
    });
    if (canUseAI && turns.length <= 6)
      button(
        t(
          "Mit OpenAI fortsetzen und Antworten übermitteln|Continue with OpenAI and share my answers",
        ),
        () => {
          ai = true;
          run(continueTalk);
        },
      );
  }
});
