# Wochenaufgabe: nächsten Blogartikel schreiben und einplanen

Dieser Text ist der Auftrag für Claude Code, der jeden **Sonntag um 10:00** auf dem 24/7-Rechner „KI-Zentrale“ läuft
(Windows-Aufgabenplanung → `tools/blog/wochenaufgabe.ps1`). Der Artikel bekommt das Datum des **kommenden Dienstags** und
erscheint dort automatisch um ca. 06:15 Uhr. Bis dahin kann Andreas ihn im Pull Request ansehen und stoppen.

## Ablauf

1. Repo aktualisieren: `git checkout main && git pull`. Neuen Zweig `blog/<JJJJ-MM-TT>-<slug>` anlegen.
2. `marketing/redaktion/LEITFADEN.md` und `marketing/redaktion/PLAN.md` vollständig lesen. Zwei bestehende Artikel aus
   `site/src/blog/` lesen (Ton, Aufbau, Länge).
3. Thema: die erste Zeile in `PLAN.md` mit Status „offen“, deren Datum der kommende Dienstag ist. Gibt es für diesen Dienstag
   schon einen Artikel (Datei mit diesem `date:`), nichts tun und mit „bereits geplant“ beenden. Ist die nächste offene Zeile
   älter (verpasste Woche), sie auf den kommenden Dienstag ziehen und das Datum in `PLAN.md` anpassen.
   Wenn das Thema wegen eines aktuellen Anlasses offensichtlich schlechter passt als ein anderes aus dem Plan, darf getauscht werden (in PLAN.md vermerken).
4. Recherche mit WebSearch/WebFetch: Was suchen Menschen zu dem Thema (Fragen, Begriffe)? Was schreiben die besten deutschsprachigen
   Artikel, und was fehlt ihnen? 3–6 seriöse Quellen finden, jede geöffnet und geprüft. Keine Zahl ohne Quelle, nichts erfinden.
5. Artikel schreiben: `site/src/blog/<slug>.md` nach Leitfaden (1.800–3.000 Wörter, Du-Form, keine Gedankenstriche,
   Damen und Herren, „Lieber nicht“, Kurz zusammengefasst, Quellen, 2–3 interne Links, ein Tuckly-Abschnitt nur mit fertigen Funktionen).
   Danach den Text einmal kritisch als Redakteurin gegenlesen: Wo ist er vage, wiederholt sich, verspricht zu viel? Überarbeiten.
6. Bilder: Titelbild (`--format quer`) und 2–3 Bilder im Text (`--format hoch`) mit `node tools/blog/bild.mjs` erzeugen
   (Schlüssel in der Umgebungsvariable `GEMINI_API_KEY`). Jedes Bild mit dem Read-Werkzeug ansehen; Fehler (Schrift, Logos,
   doppelte oder verformte Teile, falsche Kleidung) → neu erzeugen, höchstens 3 Versuche je Bild. Pin-Bild (`--format pin`) nach
   `marketing/social/<datum>-<slug>/pin.webp`.
7. Optional: in einem passenden älteren Artikel einen Link auf den neuen Artikel ergänzen.
8. Social-Paket `marketing/social/<datum>-<slug>/posts.md` nach `marketing/social/VORLAGE.md`.
9. `PLAN.md`: Status „fertig“, Slug eintragen.
10. Prüfen: `node tools/blog/pruefen.mjs <slug>` muss ✓ zeigen, `node site/build.mjs` fehlerfrei, `BLOG_DRAFTS=1 node site/build.mjs`
    zeigt den Artikel in der Liste. Bei Fehlern korrigieren und erneut prüfen.
11. Commit (Nachricht: „Blog: <Titel> (erscheint <TT.MM.>)“), `git push -u origin <zweig>`, Pull Request auf `main` mit
    `gh pr create` (Titel wie Commit, Text: Zusammenfassung, Wortzahl, Quellenliste, Hinweis „Erscheint am <Dienstag> um ca. 6:15 Uhr.
    Zum Stoppen: PR rückgängig machen oder Andreas sagt im Projekt Bescheid.“), Andreas (`L0Landi2k`) als Assignee.
12. Wenn Prüfung und Build grün sind: `gh pr merge --squash --delete-branch`. Der Artikel liegt dann unsichtbar auf `main`
    und erscheint am Dienstag. Wenn etwas nicht grün wird: PR als Entwurf lassen, nicht mergen, Grund in den PR schreiben.
13. Ergebnis in `marketing/redaktion/LOG.md` anhängen (Datum, Slug, Wörter, PR-Link, Kosten der Bilder grob) und mit kurzer Zusammenfassung enden.

## Grenzen

- Nur Dateien unter `site/src/blog/`, `site/src/img/blog/`, `marketing/` ändern. Nie Code, Workflows, Rechtstexte oder App-Dateien.
- Nie Schlüssel in Dateien schreiben oder committen.
- Kein Artikel ist besser als ein schlechter: Wenn das Thema nicht genug Substanz für 1.800 ehrliche Wörter hat, ein anderes aus dem Plan nehmen.
