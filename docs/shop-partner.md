# Shop-Partner in „Was dir fehlt“

Stand: vorbereitet und **aus**. Es gibt noch keinen Partner. Ohne Partner zeigt die App nur Beispielbilder.

## So funktioniert es

1. „Was dir fehlt“ berechnet aus dem eigenen Schrank, welche Basics fehlen (`src/domain/wardrobeGaps.ts`). Partner haben darauf keinen Einfluss.
2. Der Workflow „Partner-Feeds“ liest täglich den Produkt-Feed jedes Partners, erkennt darin die 13 Basics (`src/domain/partners.ts`) und
   schickt nur diese Produkte an den Server.
3. Die App fragt den Server nach Angeboten zu den fehlenden Basics (nur Kennung, Land, Damen/Herren), zeigt sie mit „Anzeige“ und
   öffnet beim Antippen den Partner-Link. Bilder laufen über unseren Server, der Shop erfährt vor dem Antippen nichts.
4. Klicks zählt der Server je Tag, Partner und Basic, ohne Konto. Das Netzwerk bekommt als Klick-Kennung nur das Basic (`tuckly-trench`),
   damit in der Abrechnung sichtbar ist, welche Basics Käufe bringen.

## Was ein Shop liefern muss

Nur seinen vorhandenen Produkt-Feed. Unterstützt werden CSV/TSV, Google-Merchant-XML und JSON-Zeilen, auch als gzip. Die Spalten des
Google-Merchant-Formats und verbreiteter Netzwerk-Feeds werden erkannt, abweichende Namen trägt man unter `columns` ein. Es braucht keine
Programmierung auf Shop-Seite.

## Partner eintragen

1. Beim Affiliate-Programm des Shops (oder seinem Netzwerk) bewerben und freischalten lassen. Dabei klären: Werbung in einer App erlaubt?
   Dürfen Produktbilder für die Anprobe verwendet werden (`tryOn`)?
2. Feed prüfen, ohne etwas zu senden: `node tools/partners/import.mjs --dry feed.csv`
3. Repo-Secret `PARTNER_FEEDS` anlegen bzw. ergänzen (GitHub → Settings → Secrets and variables → Actions):

```json
[
  {
    "id": "beispiel-shop",
    "name": "Beispiel-Shop",
    "network": "Name des Netzwerks",
    "countries": ["DE", "AT"],
    "feedUrl": "https://… (Adresse aus dem Netzwerk, enthält oft einen Schlüssel)",
    "clickParam": "clickref",
    "currency": "EUR",
    "tryOn": false,
    "columns": { "title": "produktname" }
  }
]
```

   `network`, `clickParam`, `currency`, `tryOn` und `columns` sind freiwillig. Der Name von `clickParam` steht in der Anleitung des Netzwerks.
4. Workflow „Partner-Feeds“ von Hand starten; die Zusammenfassung zeigt, wie viele Produkte je Basic erkannt wurden.

Partner pausieren: `"active": false`. Entfernen: aus dem Secret nehmen und `DELETE /v1/admin/partners/<id>` (ADMIN_TOKEN). Bleibt ein Feed aus,
verschwinden seine Produkte nach 3 Tagen von selbst, damit keine alten Preise stehen bleiben.

## Einschalten

- Vorab nur für einzelne Konten: `PARTNERS_TESTERS` in `server/wrangler.toml`. Für alle: `PARTNERS_ENABLED = "1"`.
- Von selbst: ab **1.000 aktiven Konten** (30 Tage) an 7 Tagen in Folge, sobald mindestens ein Partner aktuelle Produkte hat
  (`src/domain/rollout.ts`). Fehlt dann noch ein Partner, kommt einmal pro Woche eine Nachricht. Von Hand aus:
  `POST /v1/admin/rollout {"feature":"partners","enabled":false}`.
- Auswertung: `GET /v1/admin/partners` (Produkte je Basic, Klicks der letzten 30 Tage). Umsatz steht im Netzwerk.

## Vor dem ersten echten Partner

- Rechtstexte prüfen lassen (Datenschutz 3.21 liegt als Entwurf bei) und App-Datenschutzangaben in den Stores abgleichen.
- Kennzeichnung nicht entfernen: Jedes Angebot trägt „Anzeige“, darunter steht der Hinweis auf die Provision und die Reihenfolge.
- Play Console: Angabe „Enthält Werbung“ prüfen (Shop-Angebote mit Provision können darunter fallen).
