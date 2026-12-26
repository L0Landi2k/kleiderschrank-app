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
   (Stimme, Tilly-Szenen, KI-Clips, Bilder) und unter `out` speichern. Ablauf für Tilly: `marketing/social/TILLY.md`.
3. **App-Aufnahmen:** `record.mjs`, immer aus der Web-App. Andreas nimmt nichts selbst auf und seine Teile kommen nicht vor.
   Aufnahmen mit `ad: true` nutzen den Werbe-Schrank (`werbeschrank/`): erzeugte Kleidung und fertige Anproben am fiktiven Model,
   die der App als Schrank und Zwischenspeicher übergeben werden. Neue Looks dort als `look<n>.webp` und in `LOOKS` ergänzen.
4. **Schnitt:** `render.mjs`. Hook A für den normalen Beitrag, B und C als Instagram-Probe-Reels.
5. **Hochladen:** siehe MANAGER.md (Instagram-API bzw. TikTok-Planer). KI-Schalter der Plattform einschalten.

## Was `render.mjs` macht

- 1080×1920, 30 fps, H.264 High + AAC, `faststart`, ohne Edit-Liste (verlangt Instagram), ohne Wasserzeichen.
- App-Aufnahmen abgerundet auf Creme (`#F6F5F2`) unter dem Textbereich; Tilly/KI-Clips füllen das Bild.
- Videos mit Stimme: `stimme.wav` läuft durch, `takt.json` (`scenes`, `end`, `words`) bestimmt Schnitte und Untertitel.
  Videos ohne Stimme sind stumm; für Instagram brauchen sie noch Ton mit geklärten Rechten (keine Musikauswahl über die Schnittstelle).
- Texte über libass (`fonts/`: DM Serif Display = Tuckly-Überschrift, Inter, beide SIL Open Font License):
  Hook groß oben (erste 2,4 s), Szenentext als Kasten, Untertitel aus dem Sprechtext, „KI-generiert“ klein und halb durchsichtig oben links,
  sobald Tilly, ein KI-Clip oder ein KI-Bild vorkommt. Alles innerhalb der sicheren Zone (oben 140, unten 400, rechts 140 px).

## Noch zu bauende Szenen

Schon gebaut mit dem Werbe-Schrank (`record.mjs`): `ad-shop-page` (erfundener Shop), `ad-shop-result`, `ad-shop-verdict`,
`ad-shop-a/-b/-c`, `ad-stats`, `ad-shelf`, `ad-recap`, `ad-recap-top`. Woche 2 (`jan: true`, 8. Januar 2027, Netz nur
über vorbereitete Antworten aus `schrank.mjs`): `ad-tomorrow`, `ad-why`, `ad-week`, `ad-week-swap`, `ad-chat-ask`, `ad-chat`, `ad-value`,
`ad-value-item`, `ad-trip-new`, `ad-trip`, `ad-trip-pack`. Schlusskarten zeigen Bilder aus `werbeschrank/`
über `images: ['look7']` (freigestellte Teile zusätzlich `cutout: true`).

Diese Szenen brauchen ein KI-Ergebnis, ein Konto oder native Funktionen. Sie entstehen wie `ad-studio`: Ergebnis erzeugen,
der Web-App als Zustand übergeben, aufnehmen. Was die Web-App gar nicht zeigen kann (Teilen-Menü, Kalender), im Skript ersetzen.

| Name | Was zeigen | Videos |
|---|---|---|
| `share-from-shop` | Shop-App → Teilen → Tuckly → Anprobe startet | V10, V36 |
| `extension-send` | Laptop: Rechtsklick „An Tuckly senden“ (Bildschirmaufnahme am PC) | V17 |
| `add-photo` / `add-result` | Teil fotografieren → Erkennung → Produktbild | V09 |
| `group-photo` / `group-select` | Gruppenfoto mit mehreren Teilen → Teile auswählen | V28 |
| `studio-tryon` | Studio: Kombi wählen → „Echt anziehen“ → Foto | V03, V16, V21 |
| `shelf` / `archive` | Profil → Rotation: Ladenhüter, ein Teil aussortieren | V12 |
| `trip-new`, `trip-weather`, `trip-capsule`, `trip-packlist`, `trip-size`, `trip-stops`, `trip-reserve`, `trip-share`, `trip-family` | Koffer: Ziel + Daten, Wetter, Outfits je Tag, Packliste, Handgepäck, mehrere Orte, „Für alle Fälle“, Buchung teilen, Familien-Koffer | V11, V19, V26, V32, V38 |
| `calendar-occasion` | Termin im Kalender → Vorschlag mit Anlass | V29 |
| `household`, `household-outfit` | Partner & Familie → „Passend zu mir“ | V22 |
| `child`, `child-growth` | Kinderprofil, Mitwachsen | V34 |
| `season` | Saisonwechsel-Hinweis im Schrank | V35 |

`trip-new` und `trip` gibt es schon als leere Koffer-Seite; für die Videos fehlt eine Beispielreise.
