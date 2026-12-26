# Freunde, Gruppen und Outfit-Fragen einschalten

Alles ist gebaut und ausgeschaltet (`FRIENDS_ENABLED = "0"`, `PUSH_ENABLED = "0"` in `server/wrangler.toml`). Solange der Schalter aus ist, zeigt die
App nichts davon. Freigeschaltet wird mit der nächsten Store-Version, weil Mitteilungen aufs Handy einen neuen Build brauchen.

## Vorher ausprobieren

Konto-ID (Profil → Konto) in `FRIENDS_TESTERS` eintragen, mehrere mit Komma. Nur diese Konten sehen die Funktion; einladen können sie einander
und Links gehen an alle. Ohne Push kommt alles beim Öffnen der App an.

## Push einrichten (einmalig)

1. **Android:** Firebase-Projekt für `de.tuckly.app` anlegen, `google-services.json` als Datei-Secret bei EAS hinterlegen und in `app.config.js` unter
   `android.googleServicesFile` eintragen. Dienstkonto-Schlüssel (FCM V1) bei Expo unter Credentials hochladen. Nie ins Repo.
2. **iOS:** In `app.json` beim Plugin `expo-notifications` `enableRemoteNotifications` auf `true`, APNs-Schlüssel bei Expo hinterlegen
   (`eas credentials`).
3. Version in `app.json` erhöhen (runtimeVersion = App-Version), Store-Build über `store-build.yml`.
4. `PUSH_ENABLED = "1"`.

Ältere Apps bekommen weiter keine Mitteilung, sehen Fragen aber auf „Heute“.

## Einschalten

1. Rechtstexte prüfen lassen (Datenschutz 3.22, Nutzungsbedingungen § 10a) und die Store-Formulare ergänzen (`legal/store-datenschutzangaben.md`).
2. `LEGAL_IMPRINT_URL` und `LEGAL_PRIVACY_URL` müssen gesetzt sein, sonst bleibt die Funktion aus.
3. `tuckly.de/f/…` und `/i/…` prüfen: `site/worker.ts` reicht sie über die Dienst-Bindung `API` an den Server weiter.
4. `FRIENDS_ENABLED = "1"` und Server ausrollen.

## Meldungen prüfen (innerhalb von 24 Stunden)

Bei jeder Meldung geht eine Nachricht an `ALERT_WEBHOOK_URL`. Workflow „Server: Meldungen“ zeigt offene Meldungen mit Bildadressen:
`keep` = in Ordnung (Outfit wieder sichtbar), `remove` = Inhalt löschen, `ban` = Inhalt löschen und Person fürs Teilen sperren.
