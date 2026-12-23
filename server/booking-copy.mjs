import { bookingContext } from "./booking-context.mjs";
import { assess } from "./choice.mjs";

// Title, purpose of the call and the visitor's editable question.
const topics = {
  "home-header": [
    ["Ihr Vorhaben", "Your project"],
    ["Wir klären, wie Ihr Team mit KI die nächste Idee umsetzen kann.", "We’ll explore how your team can use AI to put its next idea into practice."],
    ["Was möchten Sie mit Ihrem Team erreichen?", "What would you like your team to achieve?"],
  ],
  "wp-header": [
    ["Ihr kostenloser Website-Check", "Your free website review"],
    ["Wir besprechen, welche Änderungen Ihr Team künftig selbst übernehmen könnte.", "Let’s discuss which website updates your team could handle directly."],
    ["Wo kostet die Pflege Ihrer Website besonders viel Zeit?", "Which website updates take up the most time?"],
  ],
  "pforte-header": [
    ["Ihr Ticket", "Your ticket"],
    ["Wir prüfen an einem konkreten Ticket, was Ihr Team selbst umsetzen kann und welche Prüfungen es braucht.", "We’ll use a real ticket to identify what your team can implement and which checks it needs."],
    ["Welche Änderung wartet gerade auf die Umsetzung?", "Which change is waiting to be implemented?"],
  ],
  "choice-header": [
    ["KI-Tool oder eigene Software?", "AI tool or custom software?"],
    ["Wir prüfen, ob ein KI-Tool für Ihre Idee ausreicht oder sich eigene Software lohnt.", "We’ll assess whether an AI tool can handle your idea or custom software is worth the investment."],
    ["Was soll Ihre Lösung im Alltag leisten?", "What should your solution do day to day?"],
  ],
  "home-top": [
    ["Potenzial für Ihr Team", "Your team’s potential"],
    [
      "Wir schauen uns einen Arbeitsschritt an und klären, was Ihr Team mit KI selbst übernehmen kann.",
      "Let’s look at one step in your workflow and see what your team could do with AI.",
    ],
    ["Was bremst Ihr Team gerade aus?", "What’s slowing your team down?"],
  ],
  "home-company": [
    ["Ihr nächster Schritt mit KI", "Your next step with AI"],
    [
      "Ein konkretes Beispiel genügt. Gemeinsam entscheiden wir, was Sie zuerst ausprobieren können.",
      "Bring one example. We’ll work out what you could try first.",
    ],
    [
      "Welche Aufgabe möchten Sie künftig selbst erledigen?",
      "Which task would you like to handle yourself?",
    ],
  ],
  "home-developer": [
    ["Ihr Entwicklungsprozess", "Your development process"],
    [
      "Wir gehen eine Änderung vom ersten Entwurf bis zur Veröffentlichung durch und klären, welche Prüfungen sich automatisieren lassen.",
      "We’ll follow a change from the first draft to release and identify checks you can automate.",
    ],
    [
      "Wo stockt die Arbeit an Ihrem Kundenprojekt?",
      "Where does work on your client project get stuck?",
    ],
  ],
  "wp-result": [
    ["Ihr kostenloser Website-Check", "Your free website review"],
    ["Wir schauen uns Ihre Website an und prüfen, wo Ihr Team bei der Pflege Zeit sparen könnte.", "We’ll review your website and look for ways your team could save time on updates."],
    ["Welche Änderung kostet Sie auf Ihrer Website immer wieder Zeit?", "Which recurring website update takes up your time?"],
  ],
  "pforte-result": [
    ["Ihr offenes Ticket", "Your open ticket"],
    ["Wir prüfen an Ihrem Ticket, wie Ihr Team die Änderung selbst umsetzen und testen könnte.", "We’ll use your ticket to explore how your team could make and test the change."],
    ["Welchen Umweg soll Ihre Software Ihrem Team ersparen?", "Which extra step could your software save your team?"],
  ],
  "wp-demo": [
    ["Ihr kostenloser Website-Check", "Your free website review"],
    [
      "Wir schauen uns Ihre Website an und klären, wie Ihr Team Änderungen wie im Café-Beispiel selbst umsetzen könnte.",
      "We’ll look at your website and how your team could make changes like the one in the café demo.",
    ],
    [
      "Was möchten Sie auf Ihrer Website selbst ändern?",
      "What would you like to change on your website yourself?",
    ],
  ],
  "wp-intro": [
    ["Ihre Website selbst pflegen", "Managing your own website"],
    [
      "Wir besprechen, wie Ihr Team Inhalte mit KI ändern, prüfen und veröffentlichen könnte.",
      "Let’s explore how your team could edit, review and publish content with AI.",
    ],
    [
      "Für welche Änderung brauchen Sie heute Hilfe?",
      "Which website update do you need help with today?",
    ],
  ],
  "wp-cost": [
    [
      "Lohnt sich der Wechsel von WordPress?",
      "Is it worth moving away from WordPress?",
    ],
    [
      "Wir vergleichen den heutigen Pflegeaufwand mit dem Aufwand für einen Wechsel. Eine grobe Schätzung reicht.",
      "We’ll compare the effort of maintaining your site with the cost of switching. Rough estimates are fine.",
    ],
    [
      "Wie oft ändern Sie Ihre Website und wie viel Zeit oder Geld kostet das?",
      "How often do you update your website and how much time or money does it cost?",
    ],
  ],
  "wp-footer": [
    ["Ihr kostenloser Website-Check", "Your free website review"],
    [
      "An Ihrer letzten Änderung prüfen wir, wo sich bei der Website-Pflege Zeit oder Kosten sparen lassen.",
      "We’ll use your last update to look for ways to save time or money on website maintenance.",
    ],
    [
      "Welche Änderung war zuletzt aufwendiger als erwartet?",
      "Which recent change took more work than expected?",
    ],
  ],
  "pforte-top": [
    ["Ihr offenes Ticket", "Your open ticket"],
    [
      "Wir prüfen, ob Ihr Team die Änderung mit KI selbst umsetzen könnte und welche Tests dafür nötig wären. Eine kurze Beschreibung ohne interne Links genügt.",
      "We’ll explore whether your team could make the change with AI and what tests it would need. A short description without internal links is enough.",
    ],
    [
      "Was soll nach der Änderung besser funktionieren?",
      "What should work better once the ticket is resolved?",
    ],
  ],
  "pforte-footer": [
    ["Ihre Wunschfunktion", "Your feature request"],
    [
      "Wir besprechen, wie Ihr Team die Funktion in der bestehenden Software ausprobieren und sicher freigeben könnte.",
      "Let’s look at how your team could try the feature in your existing software and approve the change safely.",
    ],
    [
      "Welche Funktion fehlt Ihrem Team im Alltag?",
      "What feature is your team missing in its daily work?",
    ],
  ],
  "choice-top": [
    ["Ihre Idee im Praxischeck", "A practical review of your idea"],
    [
      "Wir klären, wie weit Sie mit ChatGPT oder Claude kommen und wann sich eigene Software lohnt.",
      "We’ll explore what ChatGPT or Claude can do for you and when custom software is worth the investment.",
    ],
    [
      "Welche Aufgabe soll die KI für Sie übernehmen?",
      "What task would you like AI to handle for you?",
    ],
  ],
  "choice-result": [
    ["Ihr Ergebnis im Gespräch", "Discuss your result"],
    [
      "Wir besprechen, wie die Einschätzung zu Ihrem Arbeitsablauf passt und was Sie als Erstes testen können.",
      "We’ll discuss how the recommendation fits your workflow and what to test first.",
    ],
    [
      "Was möchten Sie an der Einschätzung klären?",
      "What would you like to clarify about the recommendation?",
    ],
  ],
  "choice-footer": [
    [
      "Unnötige Entwicklungskosten vermeiden",
      "Avoid unnecessary development costs",
    ],
    [
      "Wir suchen einen kleinen Test, mit dem Sie den Nutzen prüfen können, bevor Sie Geld in Entwicklung investieren.",
      "We’ll find a small test to check the benefits before you invest in development.",
    ],
    [
      "Welche Aufgabe kostet Ihr Team heute besonders viel Zeit?",
      "Which task takes up too much of your team’s time?",
    ],
  ],
};
const outcomes = {
  tool: ["Ein KI-Tool könnte ausreichen.", "An AI tool may be enough."],
  repo: [
    "Ein KI-Tool mit geprüften Anweisungen könnte ausreichen.",
    "An AI tool with reviewed instructions may be enough.",
  ],
  build: [
    "Eine eigene Anwendung könnte sich lohnen.",
    "Custom software may be worth considering.",
  ],
};

export function bookingCopy(entry, lang) {
  const { source, check } = bookingContext(entry.source, entry.check);
  if (!source || !Object.hasOwn(topics, source)) return null;
  const i = lang === "de" ? 0 : 1;
  const [title, intro, question] = topics[source].map((pair) => pair[i]);
  const copy = { title, intro, question, notice: "" };
  if (!check) return copy;
  const [example, ...answers] = check.split(".");
  if (example !== "own") {
    copy.notice = [
      "Sie haben ein Beispiel ausprobiert. Wir behandeln die Antworten als Beispiel, nicht als Angaben zu Ihrem Unternehmen.",
      "You tried an example. Its answers describe the example, not your business.",
    ][i];
    copy.question = [
      "Wie sieht der Ablauf bei Ihnen aus?",
      "How does this work in your business?",
    ][i];
    if (source === "choice-result")
      copy.title = [
        "Vom Beispiel zu Ihrer Aufgabe",
        "From the example to your task",
      ][i];
  } else {
    copy.notice = [
      "Ihre bisherigen Antworten werden zur Vorbereitung mitgeschickt.",
      "Your answers will help us prepare for the call.",
    ][i];
    if (answers.length === 5)
      copy.notice = outcomes[assess(answers).outcome][i] + " " + copy.notice;
  }
  return copy;
}

export function bookingIntro(source, lang) {
  return source === "home-company"
    ? lang === "de"
      ? "Gemeinsam schauen wir uns eine Aufgabe aus Ihrem Alltag an und klären, wie Ihr Team sie mit KI selbst erledigen kann."
      : "We’ll look at a task from your day-to-day work and explore how your team can handle it using AI."
    : bookingCopy({ source }, lang)?.intro;
}
