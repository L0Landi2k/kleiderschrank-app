# Instagram automatisch bespielen

Der Cloudflare-Worker `tuckly-instagram` postet Beiträge aus `beitraege.json` zur geplanten Zeit auf @tuckly.de. Er läuft
alle 5 Minuten in der Cloud, unabhängig von Rechnern und Claude-Sitzungen. Grundlage ist die offizielle „Instagram API mit
Instagram-Login“ (Standardzugriff, für das eigene Konto ohne App-Prüfung durch Meta).

## Beitrag einplanen

`beitraege.json` ändern und nach main bringen, der Workflow „Instagram (automatisch posten)“ prüft und deployt.

```json
{
  "id": "V02-A",
  "art": "reel",
  "zeit": "2027-01-05T17:00:00+01:00",
  "medien": ["https://…/V02-A.mp4"],
  "titelbild": "https://…/V02-A.jpg",
  "text": "Bildunterschrift mit #Hashtags",
  "ki": true,
  "freigegeben": false
}
```

- `art`: `reel`, `probe-reel` (nur Nicht-Follower), `karussell` (2–10 JPEGs), `bild`, `story`.
- `ki: true`, sobald Tilly, ein KI-Clip oder ein KI-Bild vorkommt (setzt Metas KI-Kennzeichnung).
- `freigegeben: true` erst nach Andreas' Freigabe. Eine `id` wird nie zweimal gepostet.
- Das Repo ist öffentlich: Geplante Beiträge sind hier vorab lesbar.
- `medien` müssen öffentlich abrufbar sein, bis der Beitrag live ist (z. B. Higgsfield-Upload).
- `hoechstensProTag` gilt für alle Arten zusammen. `pausiert: true` hält alles an.
- Mehr als 12 Stunden zu spät = `verpasst`, wird nicht nachgeholt.

Dateien: Reels MP4/MOV, H.264 + AAC, 23–60 Bilder/s, 3 s bis 15 min, höchstens 300 MB, `moov` am Anfang und **keine Edit-Liste**
(ffmpeg: `-movflags +faststart -use_editlist 0`). Bilder nur JPEG, höchstens 8 MB. **Musik muss im Video sein:** Über die
Schnittstelle lässt sich keine Musik aus der Instagram-Bibliothek wählen, also nur Ton mit geklärten Rechten.

## Stand und Zahlen

Workflow von Hand starten: Konto, Stand je Beitrag, Aufrufe, Reichweite, Teilen, Speichern. Zustände: `anlegen` → `verarbeiten` →
`posten` → `live`, sonst `fehler` oder `verpasst` (Meldung an `ALERT_WEBHOOK_URL`).

## Zugang

GitHub-Secret `INSTAGRAM_TOKEN` aus dem Meta-App-Dashboard (Instagram → API-Einrichtung mit Instagram-Login → Zugriffstoken generieren).
Er gilt 60 Tage; der Worker verlängert ihn wöchentlich und speichert ihn verschlüsselt in D1 (`ig_token`). Nach einem neuen Secret den
Workflow einmal starten. Für die Zahlen braucht die Meta-App zusätzlich `instagram_business_manage_insights`.
