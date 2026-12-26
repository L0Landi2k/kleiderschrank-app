# Social-Media-Manager Tuckly (TikTok + Instagram)

Arbeitsanleitung für Claude als Social-Media-Manager. Strategie mit Belegen (Algorithmen, Top-Kanäle, Zielgruppen):
Claude Doc „Tuckly Social-Media-Strategie“ (https://claude.ai/artifact/1zuXLarSbgKBtgxt1Dz1C5). Diese Datei sagt, **wie** gearbeitet wird.

Konten: TikTok `@tuckly.de`, Instagram `@tuckly.de` (beide mit support@tuckly.de). Andreas gibt Geld frei (Higgsfield,
Werbung) und tippt Passwörter/Codes selbst. Claude erstellt, schneidet, plant, lädt hoch und wertet aus.

## Dateien

| Was | Wo |
|---|---|
| Contentplan + Skripte (Quelle der Wahrheit) | `plan/videos.mjs` |
| Lesbare Fassung (erzeugt) | `plan/PLAN.md`, `plan/SKRIPTE.md`, `plan/produktion.json` |
| Moderatorin Tilly | `TILLY.md`, `plan/tilly.mjs`, Referenzbilder `tilly/` |
| App-Aufnahmen (Web) | `tools/social/record.mjs` → `produktion/_app/` |
| Schnitt | `tools/social/render.mjs` → `fertig/` |
| Wöchentliche Auswertung | `auswertung/JJJJ-Www.md` |
| Lernregeln (was funktioniert) | `ERKENNTNISSE.md` |

`produktion/` und `fertig/` sind nicht im Git (große Dateien). Sie liegen auf dem 24/7-Rechner und als Sicherung in den Projektdateien.

## Regeln (gelten für jedes Stück)

1. **Nur Echtes:** nur Funktionen, die live in der App sind (nicht: Marktplatz, Abstimmung, Baby-Modus, Bestellmails).
   Jede Zahl mit Quelle in der Bildunterschrift. Keine erfundenen Nutzerinnen, keine Bewertungen, keine Vorher-nachher-Versprechen.
2. **KI kennzeichnen:** Jedes Video mit Tilly oder KI-Clip trägt „KI-generiert“ im Bild **und** den Plattform-Schalter
   (TikTok „KI-generierter Inhalt“, Instagram „KI-Info“ bzw. API `is_ai_generated`). Im Text heißt sie „Tilly, unsere Stylistin“.
3. **Hook in 2 Sekunden:** groß, oben, ohne Ton verständlich. Drei Varianten je Video (A Standard, B/C Probe-Reels).
4. **Teilen schlägt Liken:** Jede Bildunterschrift endet mit einem Grund zum Schicken oder Speichern („Schick das …“,
   „Speicher dir das …“) oder einer Frage, die man beantworten will.
5. **Suchbegriffe:** die zwei `search`-Begriffe kommen wörtlich in Bildtext oder Bildunterschrift vor. Höchstens 5 Hashtags.
6. **Original:** kein Wasserzeichen anderer Apps, kein Wiederhochladen fremder Clips, keine Musik einbrennen
   (Ton in der Plattform wählen; TikTok-Unternehmenskonto = nur kommerzielle Musikbibliothek).
7. **Sichere Zone:** oben 140 px, unten 400 px, rechts 140 px frei (macht `render.mjs`).
8. **Rechtliches:** Werbung für die eigene App ist als solche erkennbar (Konto = Tuckly). Keine Marken Dritter im Bild
   ohne Grund, keine Personen ohne Einwilligung, Shop-Screenshots nur als Beispiel ohne Preisvergleich.

## Ablauf pro Woche

| Wann | Was | Wer |
|---|---|---|
| So 18:00 | Auswertung der Woche (Zahlen holen, `auswertung/` schreiben, `ERKENNTNISSE.md` ergänzen) | Claude |
| So 19:00 | Plan der nächsten Woche anpassen (`videos.mjs`), fehlendes Material listen | Claude |
| Mo | Material erzeugen (Higgsfield über den Connector, App-Aufnahmen), alle Videos der Woche schneiden | Claude |
| Mo | Vorschau an Andreas (fertige Videos + Bildunterschriften), Freigabe per Karte (nur in der Anfangszeit, Ziel ist der Betrieb ohne Bestätigung) | Andreas |
| Mo–So | Veröffentlichen zu den Zeiten aus `PLAN.md` | Claude (API bzw. geplanter Beitrag) |
| täglich 21:00 | Kommentare lesen; Fragen beantworten Claude-Entwürfe, Andreas gibt frei | Claude + Andreas |

## Entscheidungsregeln (Auswertung)

Messgrößen je Video nach 72 Stunden: Aufrufe, durchschnittliche Wiedergabezeit, Anteil bis zum Ende,
Teilen je 1.000 Aufrufe, Speichern je 1.000, neue Follower, Profilaufrufe; App-Installationen über Kampagnenlinks.

- **Gewinner** (≥ 2× Median der letzten 10 Aufrufe oder Teilen/1.000 ≥ 4): Format in den nächsten 2 Wochen zweimal
  mit neuem Thema wiederholen, beste Hook-Formulierung in `ERKENNTNISSE.md`.
- **Verlierer** (< 0,5× Median und Wiedergabe < 40 %): Hook-Art 2 Wochen pausieren; erst Hook tauschen, dann Thema.
- **Probe-Reels Instagram:** Variante mit der höchsten Wiedergabezeit nach 24 h wird geteilt; die anderen bleiben privat.
- **Säulen-Mix** alle 2 Wochen neu gewichten: Anteil der Säule = Anteil an Teilen + Speichern (mind. 10 %, max. 45 %).
- **Uhrzeit:** nach 4 Wochen die zwei besten Zeitfenster aus den eigenen Insights nehmen.
- **Phasen-Tore** (Strategie-Doc): Median 1.000 Aufrufe → 1–2 Videos am Tag; Median 3.000 → Creatorinnen-Kooperationen
  und Werbung testen (nur mit Andreas' OK und Budget).

## Automatik auf dem 24/7-Rechner (Ziel)

1. **Eigenes Chrome-Profil „Tuckly“** (TikTok + Instagram angemeldet; Starforge bleibt in einem anderen Profil).
2. **Veröffentlichen:**
   - Instagram: Instagram API mit Instagram-Login (Reels mit `trial_params` für Probe-Reels, `is_ai_generated`).
     Voraussetzung: Konto entsperrt, Profi-Konto, Meta-App mit `instagram_business_content_publish`.
   - TikTok: Content Posting API braucht eine Prüfung durch TikTok (ungeprüft nur „privat“). Bis dahin lädt Claude
     im Tuckly-Chrome-Profil über den TikTok-Planer (tiktok.com/tiktokstudio) mit Datum/Uhrzeit hoch.
3. **Geplante Aufgaben** (Claude, Wochenrhythmus oben): Sonntag Auswertung + Plan, Montag Produktion, täglich Kommentare.
4. **Zahlen:** TikTok Studio und Instagram-Insights (später Windsor.ai-Connector oder offizielle APIs); App-Seite über
   Kennzahlen-Bericht (`/v1/admin/metrics`) und Store-Kampagnenlinks (Play `utm_source=tiktok|instagram`, App Store `ct=`).

## Kosten (Higgsfield Plus, Jahresabo, 1.200 Credits im Monat)

1 Credit ≈ 3 Cent. Abgebucht beim Testvideo V02 (22.12.2026): 10,65 Credits (Stimme 1,9, zwei Tilly-Szenen je 4, ein Bild 0,75),
dazu einmalig 10,5 für den Werbe-Schrank. Schätzung für den ganzen Plan in `plan/PLAN.md`, Preise in `tools/social/plan.mjs`
(`CREDITS`). Bilder über Higgsfield statt direkt über Google: gleiches Modell, gleiche Qualität, etwa halber Preis.
Ziel: < 1,50 € je fertigem Video, < 0,50 € je 1.000 Aufrufe.
