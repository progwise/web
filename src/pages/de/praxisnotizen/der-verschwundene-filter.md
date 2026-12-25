---
layout: ../../../layouts/PforteFieldNote.astro
lang: de
title: Der verschwundene Filter
description: Ein Kunde wollte in Pforte mehrere Konten bearbeiten. Nach jedem Speichern war sein Filter weg. Was Claude Code änderte und Codex im Review entdeckte.
imageAlt: Die Zeichnung zeigt eine Kundin. Sie deutet auf die Benutzerliste und fragt „Wo ist mein Filter?“ Ein blauer Filter springt aus dem Bildschirm. Der Entwickler wird hinter seiner Kaffeetasse rot.
hook: Kunde bedient, Entwickler schaut dumm aus der Wäsche … und läuft rot an.
---

Ich hatte [Pforte](https://pforte.dev/) gerade ausgeliefert und sah meinem Kunden bei der Arbeit zu. Er filterte die Benutzerliste, öffnete ein Konto, änderte etwas und speicherte. Zurück in der Liste war der Filter weg. Nächstes Konto, gleiches Spiel.

## Wo der Kunde weitermachen wollte

Mit etwas gutem Zureden beschrieb mein Kunde dem Assistenten in eigenen Worten, was er brauchte. Nach dem Speichern wollte er beim nächsten Konto in derselben Liste weitermachen. Unser Architektur-Agent half bei der Vorbereitung. Codex hielt die Anforderungen im [technischen Ticket](https://github.com/progwise/pforte/issues/136) fest.

Zukünftig wollen wir die Kundenbeschreibung direkt festhalten.

Claude Code legte Suche, Filter und Seitenzahl in der URL ab. Beim Zurückgehen nach dem Speichern war die Auswahl wieder da. Alle Checks waren grün.

## Grüne Checks, falsche Liste

Codex fand im unabhängigen Review einen zweiten Fehler. Wenn Pforte die Benutzer laden konnte, die verfügbaren Filter aber nicht, zeigte es stillschweigend alle Benutzer an. Sah tadellos aus. War nur die falsche Liste.

Claude Code korrigierte das und ergänzte einen Test. Schlägt das Laden der Filter fehl, erscheint jetzt eine Fehlermeldung. Sobald die Filter wieder verfügbar sind, führt derselbe Link zur richtigen Auswahl.

Wenige Stunden nach dem Ticket war die Änderung geprüft und bereit fürs nächste Release. Vom Ticket bis zum geprüften Code lief der Ablauf automatisiert. Wann die Änderung in Betrieb geht, entscheidet mein Kunde.

[Die Rückfrage von Codex und den Fix im Pull Request nachlesen](https://github.com/progwise/pforte/pull/138)
