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
   - App Store: Werbeangebot (Promotional Offer) mit Kennung `jahreswechsel` (Plus) bzw. `jahreswechsel_premium` (Kennungen müssen
     in der ganzen App eindeutig sein; die App erkennt `<kennung>_…`); in RevenueCat den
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
   Werbeangebot). Google: Angebot mit Tag `halbpreis`, App Store: Werbeangebot `halbpreis` (Plus) bzw. `halbpreis_<stufe>`, je 50 % für 2 Monate an den Monatsabos.
   Rückgewinnungsangebot und eigener Angebotscode lassen sich bei Apple erst anlegen, wenn die Abos genehmigt sind (nach der ersten Prüfung).
   Die App öffnet das Customer Center unter Abo → „Abo verwalten“ (ab der nächsten App-Version mit `react-native-purchases-ui` 11.1, passend zu `react-native-purchases`;
   ältere Apps landen wie bisher in der Store-Verwaltung).

Kostproben (erster Koffer, drei Vorschläge, Wochenplan, Schrankwert) und die 8 Hinweise brauchen nichts im Store.

### 2b. Zusatzkäufe (Anproben-Paket, Modell-Wechsel, Abo verschenken)

Gebaut und ausgeschaltet (`PACKS_ENABLED`, `GIFT_ENABLED` in `server/wrangler.toml`; Vorab-Test: Konto-IDs in `EXTRAS_TESTERS`).
Logik: `src/domain/extras.ts`, Kauf: `src/services/purchases` (`loadExtraOffers`/`purchaseExtra`), Buchung: `server/src/extras.ts`.
Alles **verbrauchbare Einmalkäufe** (Google Play: „In-App-Produkt“, App Store: „Consumable“), **Produkt-IDs genau so**:

| Produkt-ID | Was | DE und Euro-Länder | Polen | Türkei | UK | USA |
|---|---|---|---|---|---|---|
| `pack_tryons_20` | 20 Extra-Anproben (verfallen nicht, erst nach dem Monatskontingent) | 2,99 € | 13,99 zł | 169,99 TL | 2,49 £ | 2,99 $ |
| `pack_avatar_change` | ein zusätzlicher Modell-Wechsel | 9,99 € | 46,99 zł | 559,99 TL | 8,49 £ | 9,99 $ |
| `gift_plus_3m` | Gutschein 3 Monate Plus | 19,99 € | 94,99 zł | 1.119,99 TL | 16,99 £ | 19,99 $ |
| `gift_plus_12m` | Gutschein 1 Jahr Plus | 59,99 € | 275,99 zł | 3.329,99 TL | 50,99 £ | 53,99 $ |
| `gift_premium_12m` | Gutschein 1 Jahr Premium | 99,99 € | 458,99 zł | 5.549,99 TL | 84,99 £ | 89,99 $ |

1. Produkte in beiden Stores anlegen und in RevenueCat importieren (kein Offering nötig, die App fragt per Produkt-ID).
2. Der vorhandene Webhook reicht: RevenueCat meldet den Kauf (`NON_RENEWING_PURCHASE`), der Server bucht genau einmal je
   Transaktion; Erstattung (`CANCELLATION`, negativer Preis) nimmt Unverbrauchtes zurück bzw. macht offene Gutscheine ungültig.
3. Pakete erscheinen nur für Abonnentinnen (Abo-Seite, unter der Anprobe, wenn die Anproben verbraucht sind). Gutscheine kann jede kaufen;
   der Code (`TG-XXXXX-XXXXX`, ein Jahr gültig) steht danach auf der Abo-Seite zum Teilen und wird unter „Code einlösen“ eingelöst.
   Ein laufendes Store-Abo geht vor (Einlösen erst nach Ablauf), ein laufendes Geschenk derselben Stufe wird verlängert.
4. Danach `PACKS_ENABLED = "1"` bzw. `GIFT_ENABLED = "1"` setzen (Server-Deploy, kein App-Update nötig).

### 2c. Länderpreise (Stand 20.12.2026, Kurse EZB 18.12.)

Euro-Länder zahlen die deutschen Preise. Polen, Türkei, UK und USA bekommen eigene Preise mit ähnlicher Marge wie Deutschland.
In Google Play **nicht** die vorgeschlagenen „lokalen Preise“ übernehmen (in TR/PL oft weit darunter). Türkische Preise jedes
Vierteljahr prüfen (Lira verliert schnell an Wert). Alle anderen Länder rechnen die Stores vom Euro-Preis um.

| Land | Plus Monat | Plus Jahr | Premium Monat | Premium Jahr | Familie Monat | Familie Jahr |
|---|---|---|---|---|---|---|
| Deutschland und Euro-Länder | 6,99 € | 59,99 € | 10,99 € | 99,99 € | 12,99 € | 109,99 € |
| Polen | 32,99 zł | 275,99 zł | 50,99 zł | 458,99 zł | 59,99 zł | 504,99 zł |
| Türkei | 389,99 TL | 3.329,99 TL | 609,99 TL | 5.549,99 TL | 729,99 TL | 6.109,99 TL |
| UK | 5,99 £ | 50,99 £ | 9,99 £ | 84,99 £ | 10,99 £ | 92,99 £ |
| USA (zzgl. Sales Tax) | 6,99 $ | 53,99 $ | 9,99 $ | 89,99 $ | 11,99 $ | 98,99 $ |

### 2d. Marktplatz schaltet sich selbst ein

`server/src/rollout.ts` (Regeln `src/domain/rollout.ts`): Der Zeitjob misst einmal am Tag die aktiven Konten (letzte 30 Tage) und die
aussortierten, noch nicht verkauften Teile. Sind es an **7 Tagen in Folge mindestens 5.000 aktive Konten und 1.000 Teile**, schaltet der
Server den Marktplatz zur Laufzeit ein (ohne Deploy) und schickt eine Nachricht an `ALERT_WEBHOOK_URL`. Fehlen `STRIPE_SECRET_KEY` oder
`STRIPE_WEBHOOK_SECRET`, kommt nur die Nachricht (einmal pro Woche) und der Marktplatz bleibt aus, bis sie gesetzt sind.
- Stand: `GET /v1/admin/rollout` (ADMIN_TOKEN). Von Hand: `POST /v1/admin/rollout {"feature":"market","enabled":false}` (bleibt dann aus)
  bzw. `{"run":true}` für einen sofortigen Tageslauf.
- `ROLLOUT_AUTO = "0"`: nur melden, nie selbst einschalten.
- Dieselbe Automatik schaltet Shop-Partner in „Was dir fehlt“ ab 1.000 aktiven Konten ein, siehe [shop-partner.md](shop-partner.md).
- Weitere Funktionen nach demselben Muster: Eintrag in `ROLLOUT_RULES` und je ein Fall in `missingFor`/`alreadyOn`.

## 3. Store-Builds (EAS)

Workflow **Actions → „Store-Build (Play / App Store)“** von Hand starten (Plattform wählen, optional „einreichen“).

- Bundle-ID/Package ist `de.tuckly.app` (festgelegt 15.12.2026, Play-App angelegt) und darf nie mehr geändert werden.
- **Android**: Play-Konsole → App anlegen. Den ersten AAB einmal von Hand hochladen (Play verlangt das), danach geht „einreichen“
  automatisch: Dienstkonto mit Play-Zugriff anlegen, JSON-Schlüssel als Secret `PLAY_SERVICE_ACCOUNT_JSON` (nur Recht „Test-Tracks“, nicht Produktion). Ziel: interner Test.
  Den Upload-Schlüssel verwaltet EAS (Play App Signing).
- **iOS**: Bundle-ID `de.tuckly.app` (mit App Group `group.de.tuckly.app`) und die App in App Store Connect sind angelegt
  (19.12.2026, Team-ID `B969X9DBS5`, App-ID `6849567537`, beide fest im Workflow). App Store Connect → Benutzer und Zugriff →
  Integrationen → Team-Schlüssel mit Rolle „Admin“ anlegen, .p8 einmal laden und als Secrets `ASC_API_KEY_P8` (Dateiinhalt),
  `ASC_KEY_ID`, `ASC_ISSUER_ID` hinterlegen. Der Workflow legt damit beim ersten iOS-Lauf Zertifikat und Profile bei EAS an,
  baut die IPA und reicht sie mit „einreichen“ bei TestFlight ein. Interne Tester (bis 100, Team-Mitglieder) brauchen keine Prüfung,
  externe Tester erst nach der Beta-Prüfung von Apple.
- **Automatik** (nur Testerinnen, nie öffentlich): „Store: neue Fassung bei Bedarf“ (`store-auto.yml`, abends) baut und reicht ein, sobald
  sich der native Fingerabdruck ändert (`tools/store/fingerprint.mjs`, erledigt = Tag `store-<plattform>-<abdruck>`). „Store: Stand
  abgleichen“ (`store-sync.yml`, 4× täglich) gibt iOS-Builds an die TestFlight-Gruppe „Tester“ samt Beta-Prüfung und meldet dem Server
  die verfügbaren Fassungen (`/v1/admin/store-releases`). Daraus entsteht in der App der Hinweis „Neue Version verfügbar“.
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
