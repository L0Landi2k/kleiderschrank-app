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
2. Apps hinzufügen: Google Play (Package `de.tuckly.app`) und App Store (Bundle-ID).
3. In beiden Stores die Abos anlegen, **Produkt-IDs genau so**: `plus_monthly`, `plus_yearly`, `premium_monthly`, `premium_yearly`
   (Google Play: je Abo ein Basisplan, Name egal). Preise: Plus 6,99 €/59,99 €, Premium 10,99 €/99,99 €.
4. In RevenueCat die vier Produkte importieren und einem Angebot (Offering „default“) zuordnen; Pakettypen egal, die App sucht nach Produkt-ID.
5. Webhook: Integrations → Webhooks → URL `https://<Server>/v1/webhooks/revenuecat`, Authorization-Wert frei wählen
   und denselben Wert als GitHub-Secret `REVENUECAT_WEBHOOK_AUTH` setzen (Workflow „Server“ überträgt ihn).
6. Öffentliche SDK-Schlüssel (Project settings → API keys) als GitHub-**Variables**: `REVENUECAT_ANDROID_KEY` (`goog_…`), `REVENUECAT_IOS_KEY` (`appl_…`).

Die App kauft unter der anonymen Konto-ID (`u_…`); „Käufe wiederherstellen“ zieht ein Abo auf ein neues Konto um (Server: Ereignis TRANSFER).

### 2a. Abo-Angebote (Jahresabo-Wechsel, Einladung, Rückkehr, Kündigung)

Alles ist gebaut und bleibt unsichtbar, bis das jeweilige Angebot im Store existiert (die App fragt RevenueCat, ob es das Angebot gibt).
Logik: `src/domain/offers.ts`, Kauf: `src/services/purchases`, Server-Belohnungen: `server/src/rewards.ts`.

1. **Jahresabo-Wechsel** (nach Monat 1 und 3, Karte auf „Heute“ + Hinweis, danach nur auf der Abo-Seite): erstes Jahr 11 Monate zum
   Preis von Plus 49,99 € bzw. Premium 84,99 €.
   - Google Play: an `plus_yearly` und `premium_yearly` je ein Angebot mit Tag `jahreswechsel` (Einführungspreis für einen Zeitraum,
     Berechtigung „Entwickler-bestimmt“).
   - App Store: Werbeangebot (Promotional Offer) mit Kennung `jahreswechsel` an beiden Jahresabos; in RevenueCat den
     In-App-Purchase-Schlüssel (`.p8`) hinterlegen, sonst kann das SDK Werbeangebote nicht signieren.
2. **Einladung** (Eingeladene: 1 Monat Plus gratis; Einladende: 1 Gratismonat, sobald die Freundin zahlt, höchstens 10-mal):
   - Google Play: an `plus_monthly` ein Angebot mit Tag `einladung` (kostenloser Zeitraum 1 Monat, „Entwickler-bestimmt“).
   - App Store: eigener Angebotscode (Custom Offer Code) für `plus_monthly`, 1 Monat gratis. Den Code als `INVITE_OFFER_CODE_IOS`
     und die numerische App-ID als `APPLE_APP_ID` in `server/wrangler.toml` eintragen.
   - Gratismonat der Einladenden: Der Server verlängert ein laufendes Abo über die RevenueCat-API (Google: `defer`, Apple: `extend`,
     höchstens zweimal im Jahr) oder schenkt einen Monat Plus, wenn kein Abo läuft. Dafür den **geheimen** RevenueCat-API-Schlüssel
     (v1, `sk_…`) als GitHub-Secret `REVENUECAT_API_KEY` setzen (Workflow „Server“ überträgt ihn).
   - Danach `REFERRAL_GIFT_MONTH = "1"` in `server/wrangler.toml` (Einladungen selbst brauchen `POLLS_ENABLED = "1"`, siehe Abstimmung).
3. **Partner-Geschenk**: Wer kostenlos einem Haushalt beitritt, bekommt einmal (je Gerät) einen Monat Plus mit Probe-Mengen.
   Braucht nichts im Store, läuft mit `HOUSEHOLD_ENABLED`.
4. **Rückkehr** (30 Tage nach Abo-Ende, Abo-Seite): erster Monat Plus für 1,99 €.
   - Google Play: an `plus_monthly` ein Angebot mit Tag `rueckkehr` (Einführungspreis 1,99 € für 1 Monat, Berechtigung „Rückgewinnung“).
   - App Store: Rückgewinnungsangebot (Win-back Offer) für `plus_monthly`, Kennung `rueckkehr`, 1,99 € für 1 Monat.
5. **Kündigungsangebot** (2 Monate zum halben Preis): RevenueCat → Customer Center einrichten (Kündigungs-Umfrage mit „Zu teuer“ →
   Werbeangebot). Google: Angebot mit Tag `halbpreis`, App Store: Werbeangebot `halbpreis`, je 50 % für 2 Monate an den Monatsabos.
   Die App öffnet das Customer Center unter Abo → „Abo verwalten“ (ab der nächsten App-Version mit `react-native-purchases-ui` 11.1, passend zu `react-native-purchases`;
   ältere Apps landen wie bisher in der Store-Verwaltung).

Kostproben (erster Koffer, drei Vorschläge, Wochenplan, Schrankwert) und die 8 Hinweise brauchen nichts im Store.

## 3. Store-Builds (EAS)

Workflow **Actions → „Store-Build (Play / App Store)“** von Hand starten (Plattform wählen, optional „einreichen“).

- Bundle-ID/Package ist `de.tuckly.app` (festgelegt 15.12.2026, Play-App angelegt) und darf nie mehr geändert werden.
- **Android**: Play-Konsole → App anlegen. Den ersten AAB einmal von Hand hochladen (Play verlangt das), danach geht „einreichen“
  automatisch: Dienstkonto mit Play-Zugriff anlegen, JSON-Schlüssel als Secret `PLAY_SERVICE_ACCOUNT_JSON`. Ziel: interner Test, als Entwurf.
  Den Upload-Schlüssel verwaltet EAS (Play App Signing).
- **iOS**: Bundle-ID `de.tuckly.app` (mit App Group `group.de.tuckly.app`) und die App in App Store Connect sind angelegt
  (19.12.2026, Team-ID `B969X9DBS5`, App-ID `6849567537`, beide fest im Workflow). App Store Connect → Benutzer und Zugriff →
  Integrationen → Team-Schlüssel mit Rolle „Admin“ anlegen, .p8 einmal laden und als Secrets `ASC_API_KEY_P8` (Dateiinhalt),
  `ASC_KEY_ID`, `ASC_ISSUER_ID` hinterlegen. Der Workflow legt damit beim ersten iOS-Lauf Zertifikat und Profile bei EAS an,
  baut die IPA und reicht sie mit „einreichen“ bei TestFlight ein. Interne Tester (bis 100, Team-Mitglieder) brauchen keine Prüfung,
  externe Tester erst nach der Beta-Prüfung von Apple.
- Versionsnummer: `version` in `app.json` (Nutzerinnen sehen sie), die Build-Nummer zählt EAS selbst hoch.

## 4. Rechtliches

Texte als Entwurf unter `legal/` (eigener PR). Die App verlinkt fest auf `https://tuckly.de/datenschutz`, `/nutzungsbedingungen`,
`/impressum`, Kontakt `support@tuckly.de`. Diese Seiten müssen vor dem Store-Start online sein.
Erhöht sich der Umfang der Einwilligung (neuer KI-Dienst o. Ä.), `CONSENT_VERSION` in `src/domain/legal.ts` hochzählen.

## 5. Prüfer-Zugang (Play „Anmeldedaten“, App Review)

Store-Prüfer dürfen weder kaufen noch Testphasen nutzen, brauchen aber Zugriff auf alles. Deshalb:

- In der App: Profil → Abo → „Code einlösen“ → Code eingeben → Premium für 30 Tage (erneut einlösen verlängert).
- Play Console → App-Inhalte → **Anmeldedaten**: „Ja, Teile sind zugangsbeschränkt“, Anleitung mit diesem Weg und dem Code
  (Nutzername-Feld: „kein Konto nötig“, Passwort-Feld: der Code). App Store Connect: dasselbe in die Review-Notizen.
- Im Repo steht nur der SHA-256 (`REVIEW_CODE_SHA256` in `server/wrangler.toml`). Neuer Code: zufällig erzeugen (mind. 16 Zeichen),
  `printf '%s' CODEOHNEBINDESTRICHE | sha256sum` eintragen (alte Hashes kommagetrennt behalten, solange eine Prüfung läuft), Server deployen.
