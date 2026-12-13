# Store-Release: was noch eingesteckt werden muss

Die App ist technisch vorbereitet. Alles Folgende sind Schlüssel und Konten, die nur Andreas anlegen kann.
Ohne sie bleibt die jeweilige Funktion einfach aus (nichts bricht).

## 1. Absturzberichte (Sentry)

1. Konto auf https://sentry.io anlegen, **Datenregion EU (Frankfurt)** wählen, Projekt „React Native“ anlegen (Name z. B. `tuckly`).
2. In den Projekteinstellungen unter „Client Keys (DSN)“ den DSN kopieren.
3. GitHub → Repo → Settings → Secrets and variables → Actions → **Variables**:
   - `SENTRY_DSN` = der DSN (öffentlich, darf in die App)
   - optional `SENTRY_ORG` (Organisations-Kürzel) und `SENTRY_PROJECT` (`tuckly`)
4. Optional für lesbare Fehlerstellen: unter **Secrets** `SENTRY_AUTH_TOKEN` (Sentry → Settings → Auth Tokens, Rechte „project:releases“, „org:read“).
5. Auftragsverarbeitungsvertrag (DPA) in Sentry annehmen (Settings → Legal).

Wirkt ab dem nächsten Push auf `main` (Update + APK). Abschaltbar für Nutzerinnen im Profil → Datenschutz.

## 2. Abo-Kauf (RevenueCat)

1. Konto auf https://www.revenuecat.com, Projekt „Tuckly“.
2. Apps hinzufügen: Google Play (Package `app.kleiderschrank.mobile`, bzw. die endgültige Kennung) und App Store (Bundle-ID).
3. In beiden Stores die Abos anlegen, **Produkt-IDs genau so**: `plus_monthly`, `plus_yearly`, `premium_monthly`, `premium_yearly`
   (Google Play: je Abo ein Basisplan, Name egal). Preise: Plus 6,99 €/59,99 €, Premium 10,99 €/99,99 €.
4. In RevenueCat die vier Produkte importieren und einem Angebot (Offering „default“) zuordnen; Pakettypen egal, die App sucht nach Produkt-ID.
5. Webhook: Integrations → Webhooks → URL `https://<Server>/v1/webhooks/revenuecat`, Authorization-Wert frei wählen
   und denselben Wert als GitHub-Secret `REVENUECAT_WEBHOOK_AUTH` setzen (Workflow „Server“ überträgt ihn).
6. Öffentliche SDK-Schlüssel (Project settings → API keys) als GitHub-**Variables**: `REVENUECAT_ANDROID_KEY` (`goog_…`), `REVENUECAT_IOS_KEY` (`appl_…`).

Die App kauft unter der anonymen Konto-ID (`u_…`); „Käufe wiederherstellen“ zieht ein Abo auf ein neues Konto um (Server: Ereignis TRANSFER).

## 3. Store-Builds (EAS)

Workflow **Actions → „Store-Build (Play / App Store)“** von Hand starten (Plattform wählen, optional „einreichen“).

- **Vor dem ersten Upload** Bundle-ID/Package endgültig festlegen (`app.json`, z. B. `de.tuckly.app`); danach nie mehr ändern.
- **Android**: Play-Konsole → App anlegen. Den ersten AAB einmal von Hand hochladen (Play verlangt das), danach geht „einreichen“
  automatisch: Dienstkonto mit Play-Zugriff anlegen, JSON-Schlüssel als Secret `PLAY_SERVICE_ACCOUNT_JSON`. Ziel: interner Test, als Entwurf.
  Den Upload-Schlüssel verwaltet EAS (Play App Signing).
- **iOS**: App in App Store Connect anlegen. Einmal lokal `npx eas-cli credentials -p ios` (Apple-Login, Zertifikat + Profil) oder
  einen App-Store-Connect-API-Schlüssel in EAS hinterlegen; danach baut der Workflow die IPA und reicht sie bei TestFlight ein.
- Versionsnummer: `version` in `app.json` (Nutzerinnen sehen sie), die Build-Nummer zählt EAS selbst hoch.

## 4. Rechtliches

Texte als Entwurf unter `legal/` (eigener PR). Die App verlinkt fest auf `https://tuckly.de/datenschutz`, `/nutzungsbedingungen`,
`/impressum`, Kontakt `support@tuckly.de`. Diese Seiten müssen vor dem Store-Start online sein.
Erhöht sich der Umfang der Einwilligung (neuer KI-Dienst o. Ä.), `CONSENT_VERSION` in `src/domain/legal.ts` hochzählen.
