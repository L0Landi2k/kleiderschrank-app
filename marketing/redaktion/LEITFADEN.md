# Redaktionsleitfaden Tuckly-Blog

Gilt für jeden Artikel auf tuckly.de/blog und für die geplante Cloud-Aufgabe, die jeden Sonntag einen Artikel schreibt (`WOCHENAUFGABE.md`).
Ziel: Jede Woche **ein** ausführlicher, wirklich nützlicher Artikel, der auch ohne die App lesenswert ist. Lieber eine Woche
auslassen als einen dünnen Artikel veröffentlichen (Google bewertet massenhaft erzeugte, dünne Inhalte als Spam:
„scaled content abuse“, und das ganze Projekt hängt an der Glaubwürdigkeit der Seite).

## Für wen wir schreiben

- Frauen und Männer (Schwerpunkt Frauen 25–45) in Deutschland, die einen vollen Schrank haben und trotzdem „nichts anzuziehen“.
- Sie wollen konkrete Hilfe: Was ziehe ich zu Anlass X an? Wie kombiniere ich Y? Was lohnt sich zu kaufen, was nicht?
- Herren kommen in jedem Outfit-Artikel mit eigenen Vorschlägen vor, wo es passt; einmal im Monat ein Artikel mit Herren-Schwerpunkt.

## Vorbilder und was wir von ihnen übernehmen

Erfolgreiche Modeblogs und -magazine (z. B. Who What Wear, Vogue, InStyle, Stylebook, Into The Gloss bzw. deutschsprachige Blogs mit
Ratgeber-Fokus) haben gemeinsam: konkrete Kombinationen statt Allgemeinplätzen, eine wiederkehrende Formel („Basis, Festteil, Glanzpunkt“),
großzügige, ruhige Bilder, scannbare Zwischenüberschriften, eine klare Haltung („lieber nicht“), saisonale Aktualität.
Nicht übernehmen: Shopping-Strecken mit Kauflinks, Trend-Hysterie, Promi-Bezug, Clickbait.

## Ton und Sprache

- Du-Form, warm, direkt, wie eine stilsichere Freundin. Kurze Sätze, aktive Verben, keine Floskeln („In der heutigen Zeit …“).
- **Keine Gedankenstriche** (— oder –), stattdessen Punkt, Komma oder Doppelpunkt (Hausstil, wird geprüft).
- Konkret statt vage: „Satinrock zum groben Strickpullover“ statt „spannende Materialmixe“.
- Haltung zeigen: Jeder Anlass-Abschnitt hat „Lieber nicht“. Unsicherheit ehrlich benennen („im Zweifel nachfragen“).
- Nachhaltigkeit ist Haltung, kein Zeigefinger: „aus dem eigenen Schrank“, „Kosten pro Tragen“, „vor dem Kauf prüfen“.

## Aufbau eines Artikels

1. **Kopf** (Datei `site/src/blog/<slug>.md`):
   ```
   ---
   title: Hauptbegriff vorne, Nutzen hinten (höchstens 80 Zeichen)
   description: 110–165 Zeichen, sagt konkret, was man lernt; erscheint als Vorspann und in Google
   date: JJJJ-MM-TT (Erscheinungstag; Zukunft = geplant, erscheint an dem Tag um ca. 6:15 Uhr)
   category: Anlässe | Kleiderschrank | Alltag | Reisen | Pflege | Einkaufen | Stilwissen | Herren
   image: /img/blog/<slug>/titel.webp
   imageAlt: Was auf dem Bild zu sehen ist (für Screenreader und Google)
   ---
   ```
   Optional `updated: JJJJ-MM-TT`, wenn ein Artikel überarbeitet wurde.
2. **Einstieg** (2–3 Absätze): die Alltagssituation, ein belegter Fakt, was der Artikel liefert. Keine H1 (kommt aus dem Kopf).
3. **Prinzip/Formel**: eine merkbare Regel, die den Rest trägt.
4. **Hauptteil**: 5–9 `##`-Abschnitte, darunter gern `###` je Anlass/Typ, mit Listen „Damen / Herren / Lieber nicht“, Tabellen wo sinnvoll.
5. **Praxis**: Checkliste, Fahrplan oder häufige Fehler.
6. **„So hilft dir Tuckly“** bzw. ein fett gesetzter Absatz „Mit Tuckly …“: höchstens ein Abschnitt, sachlich, nur fertige Funktionen
   (Schrank per Foto, Vorschläge nach Wetter und Anlass, Wochenplan, Anprobe am Modell, Shop-Check, Koffer packen, Monatsrückblick,
   Stil-Chat). Nicht bewerben: Marktplatz, Freundinnen-Abstimmung, Bestellmails (noch aus). Den Wartelisten-Kasten setzt die Seite selbst.
7. **„Kurz zusammengefasst“** (5–7 Punkte).
8. **„## Quellen“**: alle externen Belege als Liste.

Länge: **1.800–3.000 Wörter** (Prüfung verlangt mindestens 1.500). Länge ist kein Selbstzweck: Jeder Abschnitt muss eine Frage beantworten.

## Belege, Links, Fakten

- 3–6 externe Quellen pro Artikel, nur seriöse: Behörden (Umweltbundesamt, Verbraucherzentrale), Verbände, Feuerwehr, Hochschulen,
  große Medien, Fachportale. Jede Zahl im Text braucht eine Quelle. **Nie Zahlen, Studien oder Zitate erfinden.** Jeden Link vorher öffnen
  und prüfen, ob er die Aussage wirklich trägt.
- Keine Links auf Shops, Konkurrenz-Apps oder Affiliate-Seiten. Keine Marken als Empfehlung.
- 2–3 interne Links auf andere Blogartikel (prüft das Skript), gern auch ältere Artikel um einen Link auf den neuen ergänzen.

## Bilder

- Titelbild (quer) plus mindestens 2 Bilder im Text (hoch), alle WebP unter `site/src/img/blog/<slug>/`.
- Motive in `site/src/img/blog/<slug>/bilder.json` festhalten, erzeugen mit `node tools/blog/bilder-nachholen.mjs <slug>` bzw. einzeln `node tools/blog/bild.mjs --out … --format quer|hoch "Motiv auf Englisch"` (Gemini, ca. 0,13 € je Bild; Stil ist im Skript festgelegt:
  warmes Off-White, Camel, Tageslicht, keine Schrift/Logos). Bevorzugt Flatlays und Szenen ohne erkennbare Gesichter.
- Jedes Bild ansehen, bevor es verwendet wird: falsche Hände, doppelte Schuhe, Schrift, Logos, unpassende Teile = neu erzeugen.
- Bildunterschrift endet mit „Bild: KI-generiert“ (Transparenz, AI Act Art. 50). Keine Bilder echter Personen, keine fremden Fotos ohne Lizenz.

## Rechtliches

- Keine Heilversprechen, keine Rechtsberatung, keine Werbung für Dritte, keine Kauflinks (sonst Kennzeichnungspflicht).
- Keine erfundenen Erfahrungsberichte oder „Leserinnen sagen“-Zitate.
- Neue Datenverarbeitung auf der Seite (z. B. Kommentare, Tracking) nur mit Anpassung der Datenschutzerklärung.

## Veröffentlichung

- Erscheinungstag: **dienstags**. Die Seite baut täglich um 05:15 UTC neu (`.github/workflows/site.yml`); ein Artikel mit Datum in der
  Zukunft liegt bis dahin unsichtbar im Repo. Vorschau lokal: `BLOG_DRAFTS=1 node site/build.mjs`.
- Vor dem Commit: `node tools/blog/pruefen.mjs <slug>` muss grün sein und `node site/build.mjs` fehlerfrei laufen.
- PR-Titel „Blog: …“ + nur Blog-Dateien → `.github/workflows/blog-publish.yml` erzeugt fehlende Bilder, prüft und merged automatisch.
- Nach Erscheinen: Search Console → URL prüfen → Indexierung beantragen (wenn Zugang), Social-Paket abarbeiten.

## Social Media zu jedem Artikel

Zu jedem Artikel ein Paket in `marketing/social/<datum>-<slug>/posts.md` (Vorlage: `marketing/social/VORLAGE.md`):
Instagram-Karussell (6–8 Folien), Reel/TikTok-Skript (20–40 s), 3 Pinterest-Pins (Titel, Beschreibung, Link, Pin-Bild 2:3),
Story-Idee. Kanäle gibt es noch nicht; die Pakete liegen bereit und werden gepostet, sobald Andreas die Konten angelegt hat.
KI-Moderatorin „Tilly“ nur gekennzeichnet („KI-generiert“), nie als echte Nutzerin.
