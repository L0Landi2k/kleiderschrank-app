# Social-Media-Produktion (Aufnahme + Schnitt)

Macht aus dem Contentplan (`marketing/social/plan/videos.mjs`) fertige Hochkant-Videos für TikTok und Instagram.
Arbeitsweise und Regeln: `marketing/social/MANAGER.md`. Braucht Node 20+, ffmpeg und Playwright (wie `tools/screenshots`).

```bash
node tools/social/plan.mjs                       # PLAN.md, SKRIPTE.md, produktion.json neu erzeugen
npx expo export -p web && node tools/screenshots/serve.js dist 8090 &
node tools/social/record.mjs                     # App-Szenen aus der Web-App → marketing/social/produktion/_app/
node tools/social/render.mjs V06 --hook all      # → marketing/social/fertig/V06-A|B|C.mp4 (+ .jpg Titelbild, .txt Bildunterschrift)
node tools/social/render.mjs all                 # alle Videos, deren Material vollständig ist
node tools/social/render.mjs V02 --draft         # mit Platzhaltern, um Takt und Texte zu prüfen
```

## Ablauf

1. **Plan:** `videos.mjs` ändern, `plan.mjs` laufen lassen.
2. **Higgsfield:** Aufträge aus `marketing/social/plan/produktion.json` über den Higgsfield-Connector abarbeiten
   (Tilly-Stücke mit HappyWan, KI-Clips mit Seedance, Bilder mit Nano Banana) und unter `out` speichern.
3. **App-Aufnahmen:** `record.mjs` für alles, was die Web-App ohne KI zeigen kann (Demo-Schrank, Uhr 12.12.2026).
   Den Rest nimmt man auf dem Handy auf (Liste unten), Hochformat, ohne Benachrichtigungen, und legt die Datei als
   `marketing/social/produktion/_app/<name>.mp4` ab. Bilder (`.png`) gehen auch, sie stehen dann still.
4. **Schnitt:** `render.mjs`. Hook A für den normalen Beitrag, B und C als Instagram-Probe-Reels.
5. **Hochladen:** siehe MANAGER.md (Instagram-API bzw. TikTok-Planer). KI-Schalter der Plattform einschalten.

## Was `render.mjs` macht

- 1080×1920, 30 fps, H.264 High + AAC, `faststart`, ohne Wasserzeichen.
- App-Aufnahmen abgerundet auf Creme (`#F6F5F2`) unter dem Textbereich; Tilly/KI-Clips füllen das Bild.
- Tilly-Videos: ein durchgehender Tilly-Ton, App-Szenen liegen darüber (Szenenlänge nach Anteil am Sprechtext).
  Videos ohne Tilly bleiben stumm: Ton/Musik in TikTok bzw. Instagram wählen (Musik nie einbrennen).
- Texte über libass (`fonts/`: DM Serif Display = Tuckly-Überschrift, Inter, beide SIL Open Font License):
  Hook groß oben (erste 2,4 s), Szenentext als Kasten, Untertitel aus dem Sprechtext, „KI-generiert“ oben links,
  sobald Tilly, ein KI-Clip oder ein KI-Bild vorkommt. Alles innerhalb der sicheren Zone (oben 140, unten 400, rechts 140 px).

## Handy-Aufnahmen (brauchen KI-Ergebnis, Konto oder native Funktionen)

Mit dem Tuckly-Konto von Andreas (echter Schrank oder Demo-Schrank), Bildschirmaufnahme 5–10 s, ruhige Bewegungen.

| Name | Was zeigen | Videos |
|---|---|---|
| `shop-screenshot` | Shop-Produktseite (Screenshot) in Tuckly → Shop-Anprobe öffnen | V01, V07, V13, V24, V27 |
| `shop-tryon-result` | Ergebnis der Shop-Anprobe (Teil am Modell) | V01, V07, V10, V13, V17, V27, V30, V36 |
| `shop-verdict` | Urteil: kombinierbar mit …, Ähnliches im Schrank | V01, V07, V13, V24, V30 |
| `shop-tryon-a/-b/-c` | drei Jacken nacheinander angezogen (je 3 s) | V04, V33 |
| `share-from-shop` | Shop-App → Teilen → Tuckly → Anprobe startet | V10, V36 |
| `extension-send` | Laptop: Rechtsklick „An Tuckly senden“ (Bildschirmaufnahme am PC) | V17 |
| `add-photo` / `add-result` | Teil fotografieren → Erkennung → Produktbild | V02, V09 |
| `group-photo` / `group-select` | Gruppenfoto mit mehreren Teilen → Teile auswählen | V28 |
| `studio-tryon` | Studio: Kombi wählen → „Echt anziehen“ → Foto | V03, V16, V21 |
| `shelf` / `archive` | Profil → Rotation: Ladenhüter, ein Teil aussortieren | V12 |
| `trip-new`, `trip-weather`, `trip-capsule`, `trip-packlist`, `trip-size`, `trip-stops`, `trip-reserve`, `trip-share`, `trip-family` | Koffer: Ziel + Daten, Wetter, Outfits je Tag, Packliste, Handgepäck, mehrere Orte, „Für alle Fälle“, Buchung teilen, Familien-Koffer | V11, V19, V26, V32, V38 |
| `calendar-occasion` | Termin im Kalender → Vorschlag mit Anlass | V29 |
| `chat` | Stil-Chat: Frage stellen → Antwort mit eigenen Teilen | V31 |
| `household`, `household-outfit` | Partner & Familie → „Passend zu mir“ | V22 |
| `child`, `child-growth` | Kinderprofil, Mitwachsen | V34 |
| `season` | Saisonwechsel-Hinweis im Schrank | V35 |

`trip-new` und `trip` gibt es auch aus der Web-App (leere Koffer-Seite); mit echter Reise wirkt das Handy besser.
