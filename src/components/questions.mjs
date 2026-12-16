export function flow(a, proposal) {
  const business = ![1, 2].includes(a.role),
    agency = a.who === 1,
    fresh = a.stage === 0,
    prototype = a.stage === 1;
  const steps = [];
  const ask = (key, title, hint, ...choices) =>
    steps.push({ key, title, hint, choices });
  if (proposal) {
    const context = a;
    ask(
      "scope",
      "Wofür möchten Sie ein schriftliches Angebot?|What would you like a written proposal for?",
      "Michael Vogt ruft Sie vorab persönlich an. Dabei klären Sie gemeinsam die offenen Punkte. Mit Ihrer Anfrage beauftragen Sie noch keine Arbeiten.|Michael Vogt will call you personally to clarify the details before preparing a proposal. Requesting one does not commission any work.",
      "Ein neues Projekt starten|Start a new project",
      "Bestehende Software übernehmen oder erweitern|Take over or extend existing software",
      "Unseren Entwicklungsprozess verbessern|Improve our development process",
      "Betrieb und Wartung übernehmen|Take over operations and maintenance",
      "Mehrere Vorhaben getrennt anbieten|Quote several projects separately",
    );
    ask(
      "result",
      "Was wäre für Sie das wichtigste Ergebnis?|Which outcome matters most to you?",
      "Eine erste Richtung genügt. Einzelheiten können Sie mit Michael klären.|A starting point is enough. You can discuss details with Michael.",
      ...(a.scope === 3
        ? [
            "Ausfälle früh erkennen|Detect outages early",
            "Updates und Sicherungen regeln|Arrange updates and backups",
            "Laufende Betreuung sichern|Arrange ongoing support",
          ]
        : a.scope === 2
          ? [
              "Änderungen nachvollziehbar machen|Make changes traceable",
              "KI sicherer einsetzen|Use AI with reliable checks",
              "Übergaben erleichtern|Make handovers easier",
            ]
          : [
              "Einen manuellen Ablauf vereinfachen|Simplify a manual process",
              "Mehrere Systeme verbinden|Connect multiple systems",
              "Ein bisheriges System ablösen|Replace an existing system",
              context.who === 1
                ? "Unserem Kunden die Kontrolle übergeben|Give our client control"
                : "Unabhängig weiterentwickeln können|Continue development independently",
            ]),
      "Beim Rückruf klären|Discuss during the call",
    );
    if (context.dependency === undefined || context.dependency === "")
      ask(
        "prereq",
        "Wovon hängt der Start ab?|What needs to happen before work can start?",
        "Bitte keine Zugangsdaten oder privaten Links eingeben.|Please leave out credentials and private links.",
        "Ein anderer Anbieter muss mitwirken.|Another provider needs to help.",
        "Wir brauchen Zugang zu Code oder Daten.|We need access to code or data.",
        "Ein Systemwechsel steht an.|A system migration is coming up.",
        "Wir können sofort starten.|We can start right away.",
        "Noch offen|Still unclear",
      );
    if (a.scope !== 3)
      ask(
        "ongoing",
        "Was sollen wir für die Zeit danach einplanen?|What should we plan for after delivery?",
        "Damit Sie einmalige und laufende Kosten getrennt beurteilen können.|This helps you compare one-off and ongoing costs separately.",
        "Wir übernehmen den Betrieb selbst.|We’ll run it ourselves.",
        "Betrieb und Wartung separat anbieten|Quote operations and maintenance separately",
        "Unterstützung bei Bedarf|Support as needed",
        "Beim Rückruf klären|Discuss during the call",
      );
    ask(
      "timing",
      "Wann soll das Ergebnis nutzbar sein?|When do you need the result?",
      "Wenn ein bestimmtes Datum wichtig ist, können Sie es in eigenen Worten ergänzen.|If a specific date matters, you can enter it in your own words.",
      "So bald wie möglich|As soon as possible",
      "In den nächsten drei Monaten|Within three months",
      "Später in diesem Jahr|Later this year",
      "Wir sind flexibel.|We’re flexible.",
    );
    return steps;
  }
  ask(
    "why",
    "Was hat Sie gerade heute zu uns geführt?|What brought you here today?",
    "Ein Satz reicht. Vielleicht wartet Ihr Team seit Wochen auf eine Änderung. Vielleicht funktioniert Ihr Prototyp und Sie fragen sich, ob Sie ihn schon Kunden zeigen können.|A sentence is enough. Maybe your team has waited weeks for a change. Or your prototype works and you’re wondering whether it’s ready for customers.",
  );
  ask(
    "role",
    "Welche Seite kennen Sie am besten?|Which side do you know best?",
    "So können wir die nächsten Fragen passend stellen. Sie müssen keine technischen Details kennen.|This helps us choose useful questions. You don’t need any technical knowledge.",
    "Ich kenne die Abläufe und die Menschen, die damit arbeiten.|I know the day-to-day work and the people doing it.",
    "Ich entwickle oder betreibe die Software.|I build or run the software.",
    "Ich kenne beide Seiten.|I work on both sides.",
  );
  ask(
    "stage",
    "Wo stehen Sie gerade?|Where are you today?",
    "Was trifft am ehesten zu?|Choose the closest answer.",
    "Wir haben eine Idee oder erledigen die Arbeit noch von Hand.|We have an idea or still do the work manually.",
    "Es gibt einen ersten Versuch oder Prototyp.|We have an experiment or prototype.",
    "Die Software ist im Einsatz. Wir wollen sie ändern, übernehmen oder ablösen.|The software is in use. We want to change, take over or replace it.",
  );
  if (fresh) {
    ask(
      "first",
      agency
        ? "Was würde Ihr Kunde als Erstes selbst ausprobieren wollen?|What would your client want to try first?"
        : "Was soll jemand zum ersten Mal ohne Umweg erledigen können?|What should someone be able to do without a workaround?",
      "Denken Sie an eine Person und einen konkreten Vorgang. Woran würde sie merken, dass es funktioniert?|Think of one person and one task. How would they know it worked?",
    );
    ask(
      "dependency",
      business
        ? "Worauf müssen Sie heute noch warten?|What do you have to wait for today?"
        : "Welche Abhängigkeit könnte den ersten Einsatz verzögern?|What dependency could delay the first release?",
      business
        ? "Vielleicht auf eine Freigabe, Daten aus einer anderen Abteilung oder einen Systemwechsel. Was ginge schon vorher?|Perhaps approval, data from another team or a system change. What could happen sooner?"
        : "Welche Schnittstelle, Datenquelle oder Berechtigung fehlt noch? Was ließe sich unabhängig davon testen?|Which integration, data source or permission is missing? What could you test independently?",
    );
  } else {
    ask(
      "change",
      prototype
        ? "Was klappt schon, und wo würden Sie noch zögern, jemanden damit arbeiten zu lassen?|What works already, and where would you hesitate to let someone use it?"
        : business
          ? "Wie lief die letzte Änderung, die Sie sich gewünscht haben?|What happened the last time you asked for a change?"
          : "Wie kam die letzte Änderung vom Wunsch bis in den Betrieb?|How did the last change go from request to production?",
      prototype
        ? "Ein Beispiel aus dem Alltag genügt. Was wäre die Folge, wenn es schiefgeht?|One everyday example is enough. What would happen if it went wrong?"
        : business
          ? "Wer musste mitmachen? An welcher Stelle mussten Sie warten oder nachfragen?|Who needed to help? Where did you have to wait or follow up?"
          : "Gab es einen festen Ablauf? Wer hat die Änderung beschrieben, geprüft, fachlich abgenommen und veröffentlicht?|Was there a regular process? Who described the change, reviewed it, accepted the result and released it?",
    );
    if (!a.short) {
      ask(
        "ai",
        "Wie entsteht der Code heute?|How is code written today?",
        "Auch wenn das von Änderung zu Änderung anders ist, reicht ein typisches Beispiel.|If it varies, choose a typical example.",
        "Überwiegend von Menschen ohne KI|Mostly by people without AI",
        "Mit KI und einem festen Prüfablauf|With AI and a defined review process",
        "Wir beschreiben der KI eine Idee und probieren das Ergebnis direkt aus.|We describe an idea to AI and try the result right away.",
        "Das weiß ich nicht genau.|I’m not sure.",
      );
      if (a.ai === 2)
        ask(
          "check",
          "Was hat Ihnen zuletzt gezeigt, dass die Änderung funktioniert?|What gave you confidence the last change worked?",
          business
            ? "Was haben Sie selbst ausprobiert? Was müsste auch morgen noch genauso funktionieren?|What did you try yourself? What needs to keep working tomorrow?"
            : "Wie erkennen Sie, ob dabei etwas anderes kaputtging? Wie kämen Sie zur letzten funktionierenden Version zurück?|How would you spot a regression? How would you get back to the last working version?",
        );
      if (!business) {
        ask(
          "repo",
          "Wo liegt der aktuelle Quellcode?|Where is the current source code?",
          "Der Dienst genügt. Bitte keinen privaten Link angeben.|The service name is enough. Please leave out private links.",
          "GitHub",
          "GitLab",
          "Forgejo",
          "Anderes Repository|Another repository",
          "Nur im KI-Tool oder lokal|Only in the AI tool or locally",
          "Weiß ich nicht|I’m not sure",
        );
        if (Number.isInteger(a.repo) && a.repo >= 0 && a.repo < 4)
          ask(
            "merge",
            "Wie kommt eine Änderung dort hinein?|How does a change get into that repository?",
            "Zum Beispiel direkt, über einen Pull Request oder durch einen KI-Agenten. Wer darf zusammenführen, und was wird automatisch geprüft?|For example, directly, through a pull request or by an AI agent. Who can merge and what gets checked automatically?",
          );
      }
    }
  }
  ask(
    "control",
    agency
      ? "Was soll Ihr Kunde künftig ohne Ihre Hilfe entscheiden oder ändern können?|What should your client be able to decide or change without your help?"
      : "Was möchten Sie künftig selbst in der Hand haben?|What would you like to control yourself?",
    fresh
      ? "Was möchten Sie von Anfang an selbst entscheiden, was lieber abgeben?|What would you like to decide from day one, and what would you prefer to delegate?"
      : business
        ? "Wenn morgen jemand anderes übernehmen müsste, wer könnte Zugang geben und die Daten mitnehmen?|If someone else took over tomorrow, who could grant access and take the data with them?"
        : "Wer verwaltet heute Repository, Hosting und Zugänge? Was wäre für einen Wechsel noch nötig?|Who controls the repository, hosting and access today? What would a handover still require?",
  );
  const options = {
    why: [
      "Wir möchten unabhängiger werden.|We want to rely less on a supplier.",
      "Wir planen etwas Neues.|We’re planning something new.",
      "Änderungen dauern zu lange.|Changes take too long.",
      "Wir wollen KI verlässlich einsetzen.|We want to use AI reliably.",
    ],
    first: [
      "Daten nur einmal eingeben|Enter data just once",
      "Eine Anfrage selbst erledigen|Handle a request independently",
      "Den aktuellen Stand sehen|See where things stand",
      "Eine Entscheidung freigeben|Approve a decision",
    ],
    dependency: business
      ? [
          "Eine interne Entscheidung|An internal decision",
          "Daten von anderen|Data from others",
          "Einen Systemwechsel|A system change",
          "Wir können sofort anfangen.|We can start now.",
        ]
      : [
          "Eine Schnittstelle|An integration",
          "Testdaten|Test data",
          "Zugriffsrechte|Access permissions",
          "Nichts blockiert uns.|Nothing is blocking us.",
        ],
    change: prototype
      ? [
          "Die Demo läuft, echte Daten fehlen.|The demo works with sample data only.",
          "Es klappt nur mit meiner Hilfe.|It only works with my help.",
          "Ich bin unsicher, was bei Fehlern passiert.|I’m unsure what happens if something goes wrong.",
          "Erste Nutzer arbeiten schon damit.|Early users are already using it.",
        ]
      : business
        ? [
            "Wir konnten es selbst lösen.|We handled it ourselves.",
            "Wir mussten lange warten.|We waited a long time.",
            "Die Kosten waren überraschend hoch.|It cost more than expected.",
            "Danach funktionierte etwas anderes nicht mehr.|Something else broke afterward.",
          ]
        : [
            "Mit festen Prüfungen und Freigabe|Defined checks and approval",
            "Direkt nach einem kurzen Test|Straight after a quick test",
            "Ein Dienstleister hat alles übernommen.|A supplier handled everything.",
            "Jedes Mal anders|It varies each time",
          ],
    check: [
      "Ich habe es selbst ausprobiert.|I tried it myself.",
      "Jemand anderes hat es geprüft.|Someone else checked it.",
      "Automatische Tests liefen durch.|Automated tests passed.",
      "Wir haben es noch nicht geprüft.|We haven’t checked yet.",
    ],
    merge: [
      "Direkt auf den Hauptbranch|Directly to the main branch",
      "Pull Request mit Review|Pull request with review",
      "Pull Request ohne Review|Pull request without review",
      "Ein KI-Agent übernimmt das.|An AI agent handles it.",
    ],
    control: agency
      ? [
          "Prioritäten festlegen|Set priorities",
          "Änderungen selbst umsetzen|Make changes independently",
          "Weitere Entwickler einladen|Invite other developers",
          "Den Betrieb übernehmen|Take over operations",
        ]
      : [
          "Selbst kleine Änderungen machen|Make small changes myself",
          "Den Anbieter wechseln können|Be able to switch suppliers",
          "Zugänge und Daten verwalten|Manage access and data",
          "Über Veröffentlichungen entscheiden|Decide when to release changes",
        ],
  };
  for (const step of steps) {
    if (!step.choices.length) step.choices = options[step.key];
    if (!["ai", "repo", "next"].includes(step.key))
      step.choices.push("Noch unklar|I’m not sure yet");
  }
  return steps;
}

// A clear request should open a reviewable choice even when the model is unavailable.
// This helper never submits a request.
export function asksForProposal(text) {
  if (/\b(no|not|never|don't|don’t|kein\w*|nicht|ohne)\b/i.test(text))
    return false;
  return (
    /\b(want|need|request|like|send|provide|prepare|get|receive|looking for)\b.{0,70}\b(proposal|quote|quotation)\b/i.test(
      text,
    ) ||
    /\b(möchte\w*|wollen|brauche\w*|benötige\w*|bitte|senden|schicken|erstellen|hätte\w*)\b.{0,70}\bangebot\b/i.test(
      text,
    ) ||
    /^(?:a |ein )?(?:written |schriftliches )?(?:angebot|quote|proposal)[.!? ]*$/i.test(
      text,
    )
  );
}
