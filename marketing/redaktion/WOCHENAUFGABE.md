# Wochenaufgabe: nächsten Blogartikel schreiben und einplanen

Dieser Text ist der Auftrag für die **geplante Cloud-Aufgabe** „Tuckly Blog Wochenartikel“ (Claude Code im Web, Projekt
„Kleiderschrank App“), die jeden **Sonntag gegen 10:00 Uhr** in einer frischen Sitzung startet. Der Artikel bekommt das Datum
des **kommenden Dienstags** und erscheint dort automatisch um ca. 06:15 Uhr. Gemergt wird nicht von Claude, sondern vom
Workflow `.github/workflows/blog-publish.yml` (nur PRs mit Titel „Blog:“, die ausschließlich Blog-Dateien ändern; er erzeugt
fehlende Bilder mit dem Repo-Secret `GEMINI_API_KEY`, prüft, baut und merged). Bis Dienstag früh kann Andreas den Artikel stoppen.

## Ablauf

1. Repo aktualisieren: `git fetch origin main` und auf dem Zweig arbeiten, den die Sitzung vorgibt (sonst `claude/blog-<JJJJ-MM-TT>`), Stand = `origin/main`.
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
6. Bilder: Titelbild (`quer`) und 2–3 Bilder im Text (`hoch`) plus Pin-Bild (`pin`, Ziel `marketing/social/<datum>-<slug>/pin.webp`)
   als Aufträge in `site/src/img/blog/<slug>/bilder.json` festhalten (Format siehe `tools/blog/bilder-nachholen.mjs`, Motiv auf Englisch).
   Ist ein Gemini-Schlüssel verfügbar (Umgebungsvariable `GEMINI_API_KEY` oder wie im Auftrag der geplanten Aufgabe beschrieben),
   die Bilder selbst erzeugen: `node tools/blog/bilder-nachholen.mjs <slug>` (vorher `cd tools/blog && npm ci`). Jedes Bild mit dem
   Read-Werkzeug ansehen; Fehler (Schrift, Logos, doppelte oder verformte Teile, falsche Kleidung) → Datei löschen, Motiv in
   bilder.json präzisieren, neu erzeugen (höchstens 3 Versuche je Bild). Ohne Schlüssel nur bilder.json committen: Dann erzeugt
   der Workflow die Bilder (ungeprüft), und `pruefen.mjs` meldet lokal fehlende Bilder; das ist in diesem Fall in Ordnung.
7. Optional: in einem passenden älteren Artikel einen Link auf den neuen Artikel ergänzen.
8. Social-Paket `marketing/social/<datum>-<slug>/posts.md` nach `marketing/social/VORLAGE.md`.
9. `PLAN.md`: Status „fertig“, Slug eintragen.
10. Prüfen: `node tools/blog/pruefen.mjs <slug>` muss ✓ zeigen und `BLOG_DRAFTS=1 node site/build.mjs` fehlerfrei laufen. Ohne Schlüssel
    (Bilder fehlen noch) darf nur „Bild fehlt“ übrig bleiben; den Seitenbau übernimmt dann der Workflow. Fehler korrigieren und erneut prüfen.
11. Commit (Nachricht: „Blog: <Titel> (erscheint <TT.MM.>)“), pushen, Pull Request auf `main` per `gh api repos/l0landi2k/kleiderschrank-app/pulls`
    mit **Titel „Blog: <Titel> (erscheint <TT.MM.>)“** (das „Blog:“ schaltet den automatischen Workflow frei), Text: Zusammenfassung,
    Wortzahl, Quellenliste, „Erscheint am <Dienstag> um ca. 6:15 Uhr. Zum Stoppen den PR-Merge rückgängig machen oder im Projekt Bescheid sagen.“
    Danach L0Landi2k als Assignee setzen. **Nicht selbst mergen.**
12. Nach ein paar Minuten den Workflow „Blog veröffentlichen“ des PRs prüfen (`gh api repos/l0landi2k/kleiderschrank-app/actions/runs?branch=<zweig>`).
    Rot: Ursache beheben, erneut pushen (höchstens zweimal). Grün = gemergt.
13. Ergebnis in `marketing/redaktion/LOG.md` gehört in denselben PR (vor dem Commit eintragen: Datum, Slug, Wörter, Bemerkung).
    Am Ende kurz zusammenfassen: Titel, Erscheinungstag, PR-Link, ob gemergt.

## Grenzen

- Nur Dateien unter `site/src/blog/`, `site/src/img/blog/`, `marketing/` ändern. Nie Code, Workflows, Rechtstexte oder App-Dateien.
- Nie Schlüssel in Dateien schreiben oder committen.
- Kein Artikel ist besser als ein schlechter: Wenn das Thema nicht genug Substanz für 1.800 ehrliche Wörter hat, ein anderes aus dem Plan nehmen.
