import test from "node:test";
import assert from "node:assert/strict";
import { invitation } from "../server/invitation.mjs";
import { bookingCopy, bookingIntro } from "../server/booking-copy.mjs";
import { sources } from "../server/booking-context.mjs";

test("each booking source has a distinct question in both languages", () => {
  for (const lang of ["de", "en"]) {
    const questions = Object.keys(sources).map((source) => {
      const copy = bookingCopy({ source }, lang);
      assert.ok(copy.title && copy.intro && copy.question);
      return copy.question;
    });
    assert.equal(new Set(questions).size, questions.length);
  }
  assert.equal(bookingCopy({}, "de"), null);
  assert.equal(bookingCopy({ source: "__proto__" }, "de"), null);
});

test("show recommendations only for complete personal answers", () => {
  const view = (check) => bookingCopy({ source: "choice-result", check }, "de");
  assert.match(
    view("own.internal.dialog.existing.minor.document").notice,
    /KI-Tool könnte/,
  );
  assert.match(
    view("own.internal.dialog.existing.minor.audit").notice,
    /geprüften Anweisungen/,
  );
  assert.match(
    view("own.serve.dialog.existing.minor.audit").notice,
    /eigene Anwendung/,
  );
  assert.match(
    view("shop.internal.dialog.existing.minor.document").notice,
    /Beispiel/,
  );
  assert.doesNotMatch(view("own.internal").notice, /könnte/);
  assert.equal(view("own.invalid").notice, "");
});

test("invitations use the button purpose only when the visitor did not supply a question", () => {
  for (const lang of ["de", "en"]) {
    for (const source of Object.keys(sources)) {
      const data = { source, lang, name: "Anna", goal: "  " };
      const intro = bookingIntro(source, lang);
      assert.ok(intro);
      const message = invitation(data, lang, "https://example.org/");
      assert.ok(message.includes(intro), source);
      assert.match(message, /Michael Vogt · Progwise/);
      const custom = invitation(
        { ...data, goal: "A & B?", hostName: "Alex <Test>" },
        lang,
        "https://example.org/",
      );
      assert.ok(custom.includes("A &amp; B?"));
      assert.ok(custom.includes("Alex &lt;Test&gt; · Progwise"));
      assert.ok(!custom.includes(intro) && !custom.includes("Michael Vogt"));
    }
  }
});

test("invitation integrates simple questions and safely retains other visitor wording", () => {
  const invite = (goal, lang = "de") =>
    invitation(
      { name: "Anna", lang, source: "home-company", goal },
      lang,
      "https://example.org/",
    );
  const intro = invite(
    "Wie können wir Eingangsrechnungen automatisch den passenden Bestellungen zuordnen?",
  );
  assert.ok(
    intro.includes(
      "wie Sie Eingangsrechnungen automatisch den passenden Bestellungen zuordnen können.",
    ),
  );
  assert.doesNotMatch(intro, /„|“/);
  assert.ok(
    invite("How can we match invoices to orders?", "en").includes(
      "how you can match invoices to orders.",
    ),
  );
  assert.ok(
    invite("Wie können wir unsere Daten schützen?").includes(
      "Wie können wir unsere Daten schützen?",
    ),
  );
  assert.ok(
    invite("Einkauf & <Vertrieb>").includes("Einkauf &amp; &lt;Vertrieb&gt;"),
  );
});

test("only website checks promise a review, with and without AI text", () => {
  for (const source of Object.keys(sources)) {
    for (const callLanguage of ["de", "en"]) {
      for (const invitationIntro of [undefined, "Example"]) {
        const description = invitation(
          {
            source,
            callLanguage,
            invitationIntro,
            name: "Anna",
            goal: "Elementor",
          },
          callLanguage,
          "https://example.org/",
        );
        const promise =
          callLanguage === "de"
            ? "Ich schaue mir Ihre Website vor unserem Gespräch an."
            : "I’ll review your website before our call.";
        assert.equal(
          description.split(promise).length - 1,
          ["wp-demo", "wp-result", "wp-footer", "wp-header"].includes(source) ? 1 : 0,
        );
      }
    }
  }
});

test("website checks link the submitted URL safely in both languages", () => {
  const render = (source, website, lang) =>
    invitation(
      { source, website, lang, name: "Anna" },
      lang,
      "https://example.org/manage",
    );
  for (const lang of ["de", "en"]) {
    for (const source of ["wp-demo", "wp-result", "wp-footer"]) {
      const description = render(
        source,
        "https://cafe.example.org/menu?a=1&b=2",
        lang,
      );
      const url = "https://cafe.example.org/menu?a=1&amp;b=2";
      assert.ok(
        description.includes(
          `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`,
        ),
      );
      for (const invalid of [
        "javascript:alert(1)",
        "https://user:pass@cafe.example.org",
        "invalid",
      ])
        assert.equal(
          render(source, invalid, lang),
          render(source, undefined, lang),
        );
    }
    assert.doesNotMatch(
      render("wp-cost", "https://cafe.example.org", lang),
      /cafe.example.org/,
    );
  }
});
