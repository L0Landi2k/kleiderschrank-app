# Freunde, Gruppen und Outfit-Fragen

Seit dem 26.12.2026 für alle eingeschaltet (`FRIENDS_ENABLED = "1"` in `server/wrangler.toml`), solange die App nur bei Testern ist. `"0"` schaltet alles
sofort ab, die App zeigt dann nichts mehr davon. Mitteilungen aufs Handy (`PUSH_ENABLED`) sind noch aus; bis dahin kommt alles beim Öffnen der App an.

**Durchlauf am echten Server:** Workflow „Server: Freunde prüfen“ (`tools/friends/durchlauf.mjs`): zwei Testkonten verbinden sich, fragen, antworten,
auch über den Link auf tuckly.de; danach werden sie gelöscht.

## Vor dem öffentlichen Release

- Datenschutz 3.22 und Nutzungsbedingungen § 10a anwaltlich prüfen lassen.
- Store-Formulare ergänzen (`legal/store-datenschutzangaben.md`): Name, Nutzer interagieren miteinander, Inhalte von Nutzern.
- Einmal auf zwei echten Handys durchspielen (iPhone und Android), mit Mitteilungen.

## Mitteilungen (Push) einrichten

1. Vier GitHub-Secrets anlegen: `GOOGLE_SERVICES_JSON` (Datei `google-services.json` der Android-App `de.tuckly.app` in Firebase), `FCM_SERVICE_ACCOUNT_JSON`
   (Firebase → Projekteinstellungen → Dienstkonten → neuer privater Schlüssel), `APNS_KEY_P8` und `APNS_KEY_ID` (Apple Developer → Keys → Apple Push
   Notifications service, Sandbox & Production). Nie ins Repo.
2. Workflow „Push: Schlüssel hinterlegen“ starten: prüft sie und legt sie bei Expo ab (`tools/push/setup.mjs`).
3. In `app.json` beim Plugin `expo-notifications` `enableRemoteNotifications` auf `true`. Das ändert den Fingerabdruck beider Plattformen, `store-auto.yml`
   baut und verteilt neue Fassungen. Erst nach Schritt 1 mergen, sonst entsteht eine Android-Fassung ohne Firebase. Die Version bleibt gleich
   (kein neues natives Modul); ältere Fassungen bekommen einfach keine Push-Adresse.
4. Sind die Fassungen bei den Testern: `PUSH_ENABLED = "1"`.

## Meldungen prüfen (innerhalb von 24 Stunden)

Bei jeder Meldung geht eine Nachricht an `ALERT_WEBHOOK_URL`. Workflow „Server: Meldungen“ zeigt offene Meldungen mit Bildadressen:
`keep` = in Ordnung (Outfit wieder sichtbar), `remove` = Inhalt löschen, `ban` = Inhalt löschen und Person fürs Teilen sperren.
