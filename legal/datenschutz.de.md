# Datenschutzerklärung für die App Tuckly

Stand: 26. Dezember 2026

Diese Erklärung gilt für die App „Tuckly: Smarter Kleiderschrank“ (Android, iOS, Web-Version), die Browser-Erweiterung
„Tuckly – An Anprobe senden“, die öffentlichen Abstimmungsseiten von Tuckly und die Website tuckly.de.

## 1. Verantwortlicher

Andreas Eßer
ModernMasterpieces (Tuckly ist eine Marke und ein Angebot von ModernMasterpieces)
Am Schachenwald 32
83527 Haag i. OB, Deutschland
E-Mail: support@tuckly.de

Eine Datenschutzbeauftragte ist nicht bestellt, weil die gesetzlichen Voraussetzungen (§ 38 BDSG) nicht vorliegen.
Für alle Fragen zum Datenschutz erreichst du uns unter support@tuckly.de.

## 2. Das Wichtigste in Kürze

- Tuckly braucht **kein Benutzerkonto mit Name, E-Mail oder Passwort.** Die App legt beim ersten Start ein anonymes Konto an
  (zufällige Kennung).
- **Dein Schrank liegt in erster Linie auf deinem Gerät.** Fotos, Teile, Outfits, Tagebuch und Stilprofil werden lokal gespeichert.
- Für die KI-Funktionen werden **Fotos deiner Kleidung und – wenn du das Studio nutzt – ein Foto von dir** an die KI-Dienste
  **Anthropic (Claude)** und **Google (Gemini)** übermittelt. Das geschieht erst, nachdem du in der App ausdrücklich eingewilligt hast.
  Die Anbieter nutzen diese Daten nach ihren Bedingungen **nicht zum Training** ihrer Modelle.
- Wir verkaufen keine Daten, zeigen keine Werbung und nutzen kein Werbe-Tracking.
- Du kannst dein Konto samt aller Daten auf unseren Servern jederzeit in der App löschen (Profil → Konto → Konto löschen).

## 3. Welche Daten wir verarbeiten, wofür und auf welcher Grundlage

### 3.1 Anonymes Konto und Gerätekennung

Beim ersten Start erzeugt die App ein Konto mit zufälliger Kennung (z. B. `u_…`) und einem geheimen Zugangsschlüssel, der im sicheren
Speicher deines Geräts liegt. Auf unserem Server speichern wir: Kontokennung, Hash des Zugangsschlüssels, Erstellungsdatum, Abo-Stufe
und -Laufzeit, Probezeit-Stand, Zählerstände (z. B. Zahl der erkannten Teile, Anproben), die Kosten der KI-Aufrufe, den Zeitpunkt
des letzten Kontakts der App (auf 6 Stunden genau) und die Zahl deiner aussortierten, noch nicht verkauften Teile (nur die Zahl, ohne
Angaben zu den Teilen). Die beiden letzten Werte nutzen wir nur zusammengefasst, um zu entscheiden, ab wann sich Funktionen wie der
Marktplatz lohnen.

Damit die kostenlosen Kontingente nur einmal je Gerät genutzt werden können, übermittelt die App eine Gerätekennung
(Android: Android-ID; iOS: eine zufällige, nur auf diesem Gerät gespeicherte Kennung). Auf dem Server speichern wir davon **nur einen
nicht umkehrbaren Hash**. Dieser Hash bleibt auch nach einer Kontolöschung in einer Liste „Gerät ist bereits bekannt“
(ohne Bezug zu Kontodaten) erhalten, damit kostenlose Kontingente und Einladungsbonus nicht durch Löschen und Neuanlegen mehrfach genutzt werden.

- Zweck: Bereitstellung der App, Abrechnung der Kontingente, Missbrauchsschutz.
- Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Vertrag/Nutzung der App); für die Gerätebindung der kostenlosen Kontingente Art. 6 Abs. 1 lit. f DSGVO
  (berechtigtes Interesse, die kostenlosen Kontingente vor Mehrfachnutzung zu schützen). Der Zugriff auf die Gerätekennung erfolgt
  nach § 25 Abs. 2 Nr. 2 TDDDG, weil er für den von dir gewünschten Dienst unbedingt erforderlich ist.

**Wiederherstellungscode:** Auf Wunsch erzeugt die App einen Code, mit dem du dein Konto auf ein neues Gerät mitnimmst. Wir speichern
nur einen Hash des Codes.

### 3.2 Deine Schrankdaten auf dem Gerät

Fotos deiner Kleidung, freigestellte Bilder, Angaben zu Teilen (Kategorie, Farbe, Marke, Größe, Preis, Zustand), Outfits, Trage-Tagebuch,
Bewertungen, Stilprofil, Reisen, Einstellungen und Erinnerungszeiten werden **lokal auf deinem Gerät** gespeichert (in der Web-Version
im Speicher deines Browsers). Wir haben darauf keinen Zugriff, solange du keine Cloud-Sicherung (3.6) nutzt.

Das **Freistellen** (Hintergrund entfernen) läuft auf deinem Gerät, ohne Übermittlung an uns.

### 3.3 KI-Funktionen (Anthropic Claude, Google Gemini)

Für folgende Funktionen übermittelt die App Daten über unseren Server an KI-Dienste:

| Funktion | Was übermittelt wird | Dienst |
|---|---|---|
| Teil erkennen (Kategorie, Farbe, Marke, Zustand …), Etikett-Foto | Foto des Kleidungsstücks bzw. Etiketts, Marken aus deinem Schrank als Hinweis | Anthropic |
| Neupreis-Recherche | Marke, Art des Teils, Damen/Herren (kein Foto) | Anthropic (mit Websuche) |
| Shop-Foto (einheitliches Produktbild), Teil aus Gruppenfoto herauslösen | Foto des Kleidungsstücks | Google |
| Studio-Modell / persönliches Modell | **ein Foto von dir** (Ganzkörper), freiwillig ein zweites **Foto von hinten** für die Rückansicht (wird nur einmal gesendet und nicht gespeichert), daraus erzeugte Modellbilder | Google |
| Teil dem Modell anziehen, Anprobe | Modellbild (Standard-Modell oder dein persönliches), Bilder der Teile | Google |
| Prüfung des angezogenen Teils (nur am Standard-Modell) | Bild des Teils, Standard-Modell mit dem Teil (kein Foto von dir) | Anthropic |
| Shop-Anprobe / Kaufberatung | Screenshot oder Produktbild aus einem Shop, Kurzbeschreibung deines Schranks (Kategorien, Farben, Stile – keine Fotos) | Anthropic, Google |
| Stil-Chat | deine Nachrichten, Kurzbeschreibung deines Schranks und Stilprofils | Anthropic |
| Bestellmail-Import (3.8) | Text der weitergeleiteten Bestellmail | Anthropic |
| Reise aus Buchungs-Screenshot (3.8, nur auf Wunsch) | Screenshot deiner Buchung | Anthropic |
| Eigenen Anlass beschreiben (nur auf Wunsch) | der Text, den du dazu eingibst (keine Kalendertermine, keine Fotos) | Anthropic |

**Fotos von dir:** Ein Ganzkörperfoto ist ein besonders persönliches Datum. Es kann Rückschlüsse etwa auf Aussehen, Körperform oder
(z. B. durch Kleidung oder Hilfsmittel) auf Religion oder Gesundheit zulassen. Wir verwenden es **ausschließlich**, um dein persönliches
Anprobe-Modell zu erzeugen und Kleidung darauf anzuziehen. Es findet **keine biometrische Identifizierung** statt. Wenn du kein eigenes
Foto hochladen möchtest, kannst du das mitgelieferte Standard-Modell nutzen.

- Rechtsgrundlage: Deine **Einwilligung** nach Art. 6 Abs. 1 lit. a DSGVO. Die App fragt zwei Einwilligungen getrennt ab:
  1. **Fotos deiner Kleidung an die KI-Dienste** (Erkennen, Shop-Fotos, Anziehen) – beim ersten Start. Weil die KI der Kern der App
     ist, lässt sich Tuckly ohne diese Einwilligung nicht nutzen.
  2. **Dein eigenes Foto für das persönliche Studio-Modell** – gesondert und erst, wenn du ein Foto hochlädst. Soweit das Foto
     besondere Kategorien von Daten erkennen lässt, ist dies zugleich eine ausdrückliche Einwilligung nach Art. 9 Abs. 2 lit. a DSGVO.
- Widerruf: Beide Einwilligungen kannst du jederzeit in der App widerrufen (Profil → Datenschutz). Widerrufst du die Einwilligung zum
  eigenen Foto, löschen wir dein persönliches Modell auf dem Gerät; bei eingeschalteter Cloud-Sicherung verschwinden die Bilder mit der
  nächsten Sicherung auch vom Server. Die App nutzt dann wieder das Standard-Modell. Widerrufst du die KI-Einwilligung, fragt die App
  beim nächsten Öffnen erneut; ohne Zustimmung ist sie nicht nutzbar. Dein Schrank bleibt dabei auf deinem Gerät erhalten.
- Umgang durch die Anbieter:
  - **Anthropic PBC** (USA) bzw. Anthropic Ireland Ltd.: Daten aus der kommerziellen API werden laut Anbieter nicht zum Training
    verwendet und innerhalb von 30 Tagen gelöscht; bei einem Verdacht auf Richtlinienverstöße können sie bis zu 2 Jahre gespeichert werden.
  - **Google LLC / Google Ireland Ltd.** (Gemini API, kostenpflichtige Nutzung): Eingaben und Ergebnisse werden laut Anbieter nicht zum
    Training verwendet und 55 Tage zur Missbrauchserkennung gespeichert.
  - Mit beiden Anbietern gelten deren Bedingungen zur Auftragsverarbeitung (Art. 28 DSGVO).
- Unser Server speichert die Bilder bei der Weiterleitung an die KI-Dienste **nicht**; er zählt nur Kosten und Kontingent.
  (Gespeichert werden Bilder nur in den Funktionen, die das ausdrücklich beschreiben: Cloud-Sicherung, Shop-Eingang, Abstimmung, Marktplatz, Partner-Verknüpfung, Outfit-Fragen an Freunde.)
- KI-erzeugte Bilder (Shop-Fotos, persönliches Modell, Anproben) sind in der App als „KI-generiert“ gekennzeichnet. Über diese
  Kennzeichnung kannst du ein unpassendes oder anstößiges Ergebnis per E-Mail an support@tuckly.de melden.

### 3.4 Unser Server (Cloudflare)

Unser Backend läuft bei **Cloudflare, Inc.** (Cloudflare Workers, D1-Datenbank, R2-Speicher). Bei jedem Aufruf verarbeitet Cloudflare
technisch notwendig deine IP-Adresse und Verbindungsdaten. Wir selbst speichern IP-Adressen **nur als Hash** und nur für den
Missbrauchsschutz (z. B. höchstens eine bestimmte Zahl neuer Konten oder Anfragen je Netz und Tag). Auffälligkeiten (Limit erreicht,
abgelehnte Anfragen) protokollieren wir mit Kontokennung und IP-Hash und löschen sie nach 90 Tagen; kurzlebige Zähler verfallen
automatisch nach ihrem Zeitfenster.

- Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Bereitstellung), Art. 6 Abs. 1 lit. f DSGVO (Sicherheit, Kostenschutz gegen Missbrauch).
- Mit Cloudflare besteht ein Auftragsverarbeitungsvertrag (Cloudflare Data Processing Addendum).
  Cloudflare speichert die Daten in seinem weltweiten Netz von Rechenzentren, auch außerhalb der EU (siehe Abschnitt 4).

### 3.5 Abos und Käufe (Apple, Google, RevenueCat)

Abos kaufst du über den App Store (Apple) bzw. Google Play. Die Zahlung wickeln Apple bzw. Google ab; wir erhalten **keine
Zahlungsdaten** (keine Karten- oder Kontonummern). Zur Verwaltung der Abos nutzen wir **RevenueCat, Inc.** (USA). RevenueCat erhält von
der App deine anonyme Kontokennung und die Kaufbelege der Stores und meldet uns Abo-Stufe, Laufzeit, Preis und Erstattungen.

Das gilt auch für Einmalkäufe (Anproben-Paket, Modell-Wechsel, Abo-Gutschein). Für einen Gutschein speichern wir den Code, das Konto,
das ihn gekauft hat, und das Konto, das ihn einlöst, mit Zeitpunkt. Löschst du dein Konto, entfernen wir den Bezug zu deinem Konto;
ein verschenkter, noch nicht eingelöster Code bleibt für die Beschenkte einlösbar.

- Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Vertrag), Art. 6 Abs. 1 lit. c DSGVO (steuerliche Aufbewahrung).
- Mit RevenueCat gelten dessen Bedingungen zur Auftragsverarbeitung (Art. 28 DSGVO).
- Abrechnungsdaten bewahren wir nach den steuerrechtlichen Fristen (bis zu 10 Jahre, §§ 147 AO, 257 HGB) auf.

### 3.6 Cloud-Sicherung (freiwillig)

Wenn du die Cloud-Sicherung einschaltest, speichern wir den Inhalt deines Schranks (Angaben zu Teilen, Outfits, Tagebuch, Stilprofil,
Reisen) und die Bilder deiner Teile (ohne Originalfotos) sowie – falls vorhanden – dein **persönliches Studio-Modell** in unserem Speicher bei
Cloudflare R2. So kannst du mit dem Wiederherstellungscode auf ein neues Gerät umziehen. Ausschalten oder „Sicherung löschen“ entfernt die Sicherung vom Server.

- Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (von dir gewünschte Funktion).

### 3.7 Browser-Erweiterung und Shop-Eingang

Mit der Chrome-Erweiterung kannst du ein Produktbild aus einem Online-Shop per Rechtsklick an die App senden. Übertragen werden das Bild,
die Adresse der Shop-Seite sowie Produktangaben, die auf der Seite stehen (Name, Marke, Preis, Größen, Materialbeschreibung). Die
Erweiterung liest Seiten **nur, wenn du sie per Rechtsklick auslöst**, und speichert keinen Browserverlauf. Die Sendung liegt in deinem
Eingang auf unserem Server, bis die App sie abholt oder du sie löschst. Kopplung erfolgt über einen kurzlebigen Code; die Erweiterung
erhält ein eigenes Token, das nur in deinen Eingang schreiben darf.

Shop-Anproben, die du nicht merkst, löscht die App nach 30 Tagen automatisch.

- Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO.

### 3.8 Bestellmails weiterleiten (erst aktiv, wenn die Funktion freigeschaltet ist)

Du kannst Bestellbestätigungen an deine persönliche Tuckly-Adresse weiterleiten. Die Mail wird
über **Cloudflare Email Routing** empfangen, einmalig ausgewertet (strukturierte Shop-Daten bzw. Anthropic Claude, um Artikel,
Bilder und Produktlinks zu finden) und **nicht gespeichert**. Wir behalten nur ein kurzes Protokoll (Zeit, Shop, Anzahl erkannter Teile,
höchstens die letzten 20 Einträge) und die gefundenen Produktbilder/-angaben in deinem Eingang, bis du sie übernimmst oder löschst.
Bitte leite nur Mails weiter, die du selbst erhalten hast. Die Adresse kannst du jederzeit löschen oder neu erzeugen.

**Reisebuchungen:** Leitest du eine Buchungsbestätigung (Hotel, Ferienwohnung, Flug) weiter, lesen wir ohne KI aus den strukturierten
Daten der Mail nur **Ort(e) und Reisedaten**. Dieser Reise-Entwurf liegt auf unserem Server, bis die App ihn abholt oder du ihn verwirfst,
höchstens 30 Tage. Name, Buchungsnummer und Preis werden nicht übernommen. Teilst du eine Buchung aus einer anderen App (z. B. Booking.com,
Airbnb) mit Tuckly oder fügst einen Link oder Text ein, lädt **dein Gerät** die Seite selbst und liest Ort und Daten heraus; unser Server
ist daran nicht beteiligt. Nur wenn du ausdrücklich „Screenshot der Buchung wählen“ tippst, geht dieses Bild an Anthropic, um Ort und
Daten zu lesen; es wird nicht gespeichert. Den Ort schicken wir wie bei jeder Reise an Open-Meteo (3.11), um das Wetter abzufragen.

- Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO.

### 3.9 Abstimmung „Welches Outfit?“ und Einladungen (erst aktiv, wenn freigeschaltet)

Wenn du eine Abstimmung startest, laden wir die **freigestellten Bilder der ausgewählten Teile** (keine Fotos von dir) und deine Frage
hoch und erzeugen eine öffentliche Seite mit zufälliger Adresse. Jeder mit dem Link kann sie sehen und abstimmen. Nach 7 Tagen
löschen wir Bilder und Einzelstimmen; das Endergebnis bleibt für dich noch 30 Tage sichtbar.

Abstimmende: Auf der Abstimmungsseite setzen wir ein technisch notwendiges Cookie (zufällige Kennung), damit jede Person nur einmal
abstimmt, und speichern einen Hash der IP-Adresse gegen Massenklicks. Die Seite lädt keine Skripte, keine Schriftarten oder Inhalte
Dritter und setzt keine Tracking-Cookies. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO, § 25 Abs. 2 Nr. 2 TDDDG.

Einladungscode: Wir speichern, wer wen eingeladen hat (Kontokennungen) und gehashte Gerätekennungen, damit ein Bonus je Gerät nur einmal
vergeben wird. Für den Gratismonat der Einladenden merken wir uns, wann die eingeladene Person zum ersten Mal ein Abo bezahlt hat
(nur Datum, kein Betrag), und verlängern ein laufendes Abo über RevenueCat beim jeweiligen Store um einen Monat. Wer kostenlos
einem Haushalt beitritt, bekommt einmal je Gerät einen Monat Plus; dafür speichern wir eine gehashte Gerätekennung.

### 3.10 Marktplatz (erst aktiv, wenn freigeschaltet)

Wenn du Teile verkaufst oder kaufst, verarbeiten wir Inserate (Bilder, Beschreibung, Preis, Merkmale), Bestellungen, Nachrichten zwischen
Käufer und Verkäufer, Reklamationen samt Fotos, Bewertungen sowie Verwarnungen und Sperren (mit Begründung). Zahlungen und Auszahlungen
laufen über **Stripe Payments Europe, Ltd.** (Stripe Connect); Stripe erhebt dafür Name, Anschrift, Bankverbindung und ggf.
Identitätsnachweise der Verkäufer in eigener Verantwortung. Für den Versand teilen wir der verkaufenden Person die Lieferanschrift
der kaufenden Person mit. Die Lieferanschrift gibst du beim Kauf selbst an; sie wird nur für diesen Versand genutzt.

- Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Vertrag), Art. 6 Abs. 1 lit. c DSGVO (Pflichten nach dem Digital Services Act und
  Steuerrecht, z. B. DAC7/PStTG), Art. 6 Abs. 1 lit. f DSGVO (Betrugsabwehr, Sperren gegen erneute Anmeldung gesperrter Personen
  über Geräte-Hash und Zahlungskonto).

### 3.11 Wetter und Ort

Für wetterpassende Vorschläge fragt die App die Wettervorhersage bei **Open-Meteo** (Open-Meteo.com, Schweiz) ab. Übermittelt werden
der von dir gewählte Ort bzw. dessen Koordinaten und – technisch bedingt – deine IP-Adresse. Die App nutzt **keine GPS-Ortung**.
Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO.

### 3.12 Kalender (optional)

Wenn du es erlaubst, liest die App Termine aus deinem Gerätekalender, um passende Anlässe vorzuschlagen. Die Termine werden **nur auf
deinem Gerät** ausgewertet und nicht an uns oder Dritte übertragen. Den Zugriff kannst du in den Geräte-Einstellungen entziehen.

### 3.13 Erinnerungen

Erinnerungen und Hinweise (z. B. abends „Was ziehst du morgen an?“, vor einer Reise oder einem Wetterumschwung, zu Lieblingsteilen,
die lange nicht dran waren, oder zu Größen und Wintersachen deiner Kinder) sind **lokale Benachrichtigungen** auf deinem Gerät; sie
werden aus den Daten auf dem Gerät geplant, Termine aus dem Kalender verlassen es nicht. Einen Push-Dienst nutzen wir dafür nicht; er
kommt nur bei Freunden und Gruppen (3.22) zum Einsatz, wenn du es dort erlaubst.

#### Neuigkeiten per E-Mail (freiwillig)

Im Profil kannst du freiwillig eine E-Mail-Adresse eintragen, um ab und zu Neuigkeiten und Angebote von Tuckly zu bekommen, zum
Beispiel ein Angebot zur Rückkehr etwa einen Monat nach dem Ende deines Abos oder eine Erinnerung, wenn du die App rund einen Monat
nicht geöffnet hast (höchstens alle zwei Monate, insgesamt höchstens drei solcher Mails). Dafür speichern wir an deinem Konto bei
Cloudflare: die Adresse, die Sprache, Zeitpunkt und Wortlaut-Kennung deiner Einwilligung, Zeitpunkt und IP-Adresse der Bestätigung
(Nachweis), den Tag deiner letzten App-Nutzung sowie Zeitpunkt und Art der zuletzt verschickten Mail. Für die Auswahl nutzen wir
außerdem deine Abo-Stufe und das Ende deines letzten Abos. Erst nach deiner Bestätigung über den Link in unserer Mail (Double-Opt-in)
schreiben wir dir; Bestätigst du nicht, löschen wir die Adresse nach 7 Tagen. Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1
lit. a DSGVO, § 7 Abs. 2 UWG). Du kannst sie jederzeit widerrufen: über den Abmeldelink in jeder Mail, im Profil oder per E-Mail an
support@tuckly.de; dann löschen wir die Adresse sofort. Verschickt werden die Mails über Brevo (Sendinblue SAS, 106 boulevard Haussmann,
75008 Paris, Frankreich) als Auftragsverarbeiter (Art. 28 DSGVO); Brevo verarbeitet die Daten in der EU.

### 3.14 Absturz- und Fehlerberichte (Sentry)

Damit wir Fehler beheben können, sendet die App bei einem Absturz oder Fehler einen Bericht an **Sentry** (Functional Software, Inc.,
USA; Datenspeicherung in der **EU-Region Frankfurt**): Fehlermeldung, technischer Ablauf (Stacktrace), App-Version, Betriebssystem,
Gerätemodell, Zeitpunkt und deine anonyme Kontokennung. **Fotos, Schrankinhalte, eingegebene Texte und IP-Adressen werden nicht
gespeichert**; es gibt keine Bildschirmfotos, keine Leistungsmessung, keine Konsolen-Ausgaben, und Adressen werden ohne Abfrageteil
übertragen. Berichte werden spätestens nach 90 Tagen gelöscht.

Du kannst Absturzberichte jederzeit ausschalten (Einwilligungsdialog bzw. Profil → Datenschutz → „Absturzberichte senden“).

- Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an einer stabilen, fehlerfreien App).
- Mit Sentry gelten dessen Bedingungen zur Auftragsverarbeitung (Art. 28 DSGVO).

### 3.15 App-Updates

Die App lädt Aktualisierungen über **Expo Application Services (650 Industries, Inc., USA)**. Dabei werden technisch notwendig
IP-Adresse, App-Version und Plattform übermittelt. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (sichere, aktuelle App).

### 3.16 Support-Anfragen

Wenn du uns schreibst, verarbeiten wir deine E-Mail-Adresse und deine Nachricht zur Bearbeitung (Art. 6 Abs. 1 lit. b bzw. f DSGVO)
und löschen sie, wenn die Anfrage erledigt ist und keine Aufbewahrungspflicht besteht. Mails an @tuckly.de nimmt Cloudflare Email Routing entgegen und leitet sie an unser Postfach bei Zoho Mail
(Zoho Corporation B.V., Beneluxlaan 4B, 3527 HT Utrecht, Niederlande) weiter.

**Fehler melden in der App:** Wenn du uns über „Fehler melden oder Idee schicken“ schreibst, speichern wir deinen Text, die Bildschirmfotos,
die du beifügst, und technische Angaben (App-Version, Gerätemodell, Betriebssystem, Sprache, Abo-Stufe, Zahl deiner Teile und die Namen der
zuletzt geöffneten Bereiche) zusammen mit deiner Kontokennung auf unserem Server bei Cloudflare. Zum Bearbeiten legen wir eine Kopie mit gekürzter
Kontokennung in einem nicht öffentlichen Arbeitsbereich bei GitHub (GitHub, Inc., USA) ab. Fotos fügst du selbst bei; prüfe bitte vorher, was darauf zu
sehen ist. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b bzw. f DSGVO (Fehler beheben, App verbessern). Meldungen löschen wir nach 180 Tagen oder mit deinem Konto.

### 3.17 Website tuckly.de

Die Website wird über Cloudflare (Cloudflare Workers) ausgeliefert. Beim Aufruf verarbeitet Cloudflare technisch notwendige
Verbindungsdaten (IP-Adresse, Zeitpunkt, aufgerufene Seite, Browserkennung), um die Seite auszuliefern und vor Angriffen zu schützen
(Art. 6 Abs. 1 lit. f DSGVO). Cloudflare speichert sie nur kurzzeitig nach eigenen Regeln. Schriften und Bilder laden wir von unserem eigenen Server.

#### Besucherzählung ohne Cookies

Damit wir wissen, wie viele Menschen die Website besuchen und woher sie kommen, zählen wir jeden Seitenaufruf in unserer Datenbank bei
Cloudflare (D1): Zeitpunkt, aufgerufene Seite, Herkunft (die Domain der verweisenden Seite, z. B. google.de, Kampagnen-Angaben aus dem Link
wie `utm_source` und die App, falls du die Seite in der Instagram- oder TikTok-App öffnest), Land, Region und Stadt (von Cloudflare aus der
IP-Adresse abgeleitet), Gerätetyp, Betriebssystem, Browser und bevorzugte Sprache. Die IP-Adresse selbst speichern wir nicht. Um Besucher je Tag
zu zählen, bilden wir aus IP-Adresse, Browserkennung und einem zufälligen Schlüssel, den wir nach einem Tag löschen, einen gekürzten Hash; er
lässt sich nicht auf dich zurückführen und erlaubt kein Wiedererkennen über Tage. Trägst du dich in die Warteliste ein, speichern wir diesen
Tages-Hash dort mit, um zu sehen, welche Quelle Anmeldungen bringt. Wir setzen dafür keine Cookies und lesen nichts von deinem Gerät aus.
Rechtsgrundlage ist unser berechtigtes Interesse, unsere Website und Werbung zu verbessern (Art. 6 Abs. 1 lit. f DSGVO). Die Einträge löschen
wir nach 14 Monaten.

#### Google Analytics (nur mit Einwilligung)

Wenn du im Hinweis auf der Website „Alle akzeptieren“ wählst, nutzen wir Google Analytics 4 der Google Ireland Limited (Gordon House,
Barrow Street, Dublin 4, Irland). Google setzt dazu Cookies (z. B. `_ga`, Laufzeit bis 2 Jahre) und verarbeitet deine IP-Adresse (in der EU
gekürzt, nicht gespeichert), Geräte- und Browserangaben, ungefähren Standort, aufgerufene Seiten, Verweildauer, Herkunft und Ereignisse wie das
Eintragen in die Warteliste. Mit **Google-Signalen** verknüpft Google diese Daten mit Informationen aus Google-Konten von Menschen, die bei
Google angemeldet sind und personalisierte Werbung erlaubt haben; daraus erhalten wir nur zusammengefasste, geschätzte Angaben zu
Altersgruppen, Geschlecht und Interessen unserer Besucher, nie über einzelne Personen. Zweck: verstehen, wer sich für Tuckly interessiert,
die Website verbessern und Werbung gezielter schalten. Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO, § 25 Abs. 1 TDDDG).
Ohne Einwilligung lädt die Website nichts von Google. Google kann Daten in die USA übermitteln; Google LLC ist nach dem EU-US Data Privacy
Framework zertifiziert (Art. 45 DSGVO). Wir haben die Datenverarbeitungsbedingungen von Google abgeschlossen. Analytics-Daten werden nach
14 Monaten gelöscht. Du kannst deine Einwilligung jederzeit unten auf jeder Seite unter „Cookie-Einstellungen“ widerrufen; die Google-Cookies
werden dann gelöscht. Deine bei Google gespeicherten Aktivitäten kannst du unter https://myactivity.google.com einsehen und löschen, personalisierte
Werbung unter https://adssettings.google.com abschalten. Deine Wahl selbst speichern wir im Speicher deines Browsers (kein Cookie), für 12 Monate.

#### Warteliste

Wenn du dich in die Warteliste einträgst, speichern wir deine E-Mail-Adresse, den Zeitpunkt, den Wortlaut deiner Einwilligung, den
Bereich der Seite, in dem du dich eingetragen hast, und einen gekürzten, täglich wechselnden Hash deiner IP-Adresse (Missbrauchsbremse:
höchstens 5 Eintragungen pro Stunde) in unserer Datenbank bei Cloudflare (D1). Zweck: dich zu benachrichtigen, wenn Tuckly in den
Stores verfügbar ist; einen Newsletter gibt es nicht. Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO). Du kannst
sie jederzeit per E-Mail an support@tuckly.de oder über den Abmeldelink in unserer Mail widerrufen. Für den Versand nutzen wir Brevo (Sendinblue SAS,
106 boulevard Haussmann, 75008 Paris, Frankreich) als Auftragsverarbeiter (Art. 28 DSGVO); Brevo verarbeitet die Daten in der EU.
Nach dem Eintragen schickt Brevo dir eine Bestätigungsmail (Double-Opt-in). Erst wenn du den Link darin anklickst, landet deine
Adresse in unserer Liste bei Brevo; Brevo speichert dazu Zeitpunkt und IP-Adresse der Bestätigung als Nachweis. Bestätigst du nicht,
schreiben wir dir nichts weiter.
Wir löschen deine Adresse, wenn du dich abmeldest, spätestens 6 Monate nach der Start-Nachricht.

### 3.18 Partner verknüpfen (freiwillig)

Du kannst deinen Kleiderschrank mit **einer** weiteren Person verbinden („Partner & Familie“). Dafür erzeugt eine von euch einen
Einladungscode (7 Tage gültig, einmal einlösbar; wir speichern nur einen Hash davon), die andere gibt ihn ein. Dabei verarbeiten wir:

- den **Namen**, den du für die Verknüpfung angibst (Vorname oder Spitzname, frei wählbar), und deine Freigaben,
- deinen **geteilten Schrank**, solange du „Meinen Schrank teilen“ eingeschaltet hast: die freigestellten Bilder deiner Teile und die
  Angaben, die ein Outfit braucht (Art, Farben, Muster, Passform, Jahreszeit, Anlässe, wie oft getragen). **Nicht** geteilt werden Tagebuch,
  Preise, Marken, Notizen, Originalfotos und aussortierte Teile. Dein persönliches Studio-Modell (ein KI-Bild von dir) wird nur
  geteilt, wenn du den eigenen Schalter „Mein Modell teilen“ einschaltest; dann auch die daran angepassten Teil-Ebenen,
- **Outfit-Vorschläge** zwischen euch (Kennungen der Teile, optional eine kurze Nachricht).

Empfänger ist ausschließlich die Person, mit der du dich verbunden hast. Die Daten liegen auf unserem Server bei Cloudflare.
Schaltest du das Teilen aus, löschen wir deinen geteilten Schrank sofort vom Server; löst eine von euch die Verknüpfung oder löscht
ihr Konto, löschen wir zusätzlich alle Vorschläge. Bilder, die die App der anderen Person schon geladen hat, entfernt sie beim
nächsten Abgleich aus ihrem Zwischenspeicher. Vorschläge löschen wir spätestens nach 30 Tagen.
Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Funktion, die du selbst einschaltest).

### 3.19 Familie und Kinderprofile (freiwillig)

Mit dem Abo „Familie“ gilt die Stufe für **beide Erwachsenen** eines verknüpften Haushalts (3.18); dazu speichern wir am zahlenden
Konto, wie viele Kinderprofile gebucht sind. Die KI-Kosten beider Erwachsenen rechnen wir gemeinsam ab.

Eltern können für ihre Kinder **Profile** anlegen (mit „Familie“ oder „Premium“). Ein Kinderprofil ist kein eigenes Konto: Kinder melden
sich nicht an, und es gibt **kein Foto, kein Körperbild und keine KI-Auswertung**. Gespeichert werden nur

- **Name** (Vorname oder Spitzname, frei wählbar), **Geburtstag** und **aktuelle Kleidergröße** des Kindes,
- die **Liste der Kleidungsstücke** als Stückliste (Art, Größe, Wärmeklasse, Anzahl, bei Schlafsäcken der TOG-Wert, freiwillige Notiz).

Aus Geburtstag und Größe berechnet die App auf dem Gerät, welche Größe üblich ist, was zu klein geworden ist, was zur Grundausstattung
fehlt und was für eine Reise in den Koffer gehört. Das sind Orientierungswerte, keine medizinische Beratung.
Im ersten Lebensjahr kann die App aus dieser Liste vorschlagen, was das Kind beim Schlafen oder draußen trägt (feste Regeln, keine KI); die
Temperatur, die du dafür eingibst, und der Schalter „Frühgeboren, Fieber oder krank?“ bleiben auf deinem Gerät und werden nicht gespeichert.
Die Daten liegen auf unserem Server bei Cloudflare, damit beide Elternteile dieselbe Liste sehen; Empfänger ist nur die Person, mit der
du verknüpft bist. Du trägst die Daten als sorgeberechtigte Person ein. Du kannst ein Profil jederzeit entfernen; dann löschen wir es
samt Liste. Löst ihr die Verknüpfung, behält jede von euch eine Kopie der Liste; mit dem Löschen des Kontos wird deine Kopie gelöscht.
Endet das Abo, bleibt die Liste lesbar, bis du sie entfernst oder dein Konto löschst.
Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Funktion, die du selbst nutzt).

### 3.20 Nutzungsstatistik (anonym, eigener Server)

Damit wir sehen, welche Funktionen helfen und wo Tuckly hakt, zählt unser eigener Server (Cloudflare, siehe 3.4), welche Schritte
in der App erreicht werden, z. B. „erstes Teil angelegt“, „Studio geöffnet“, „Abo-Seite geöffnet“, „Kauf begonnen/abgeschlossen“,
„Erinnerung zugestellt/geöffnet“ (mit der Art der Erinnerung), dazu die Tage, an denen die App genutzt wurde, und Abo-Ereignisse aus
RevenueCat (Probezeit, Zahlung, Kündigung, Ablauf). Gespeichert werden je Schritt das erste Erreichen mit Zeitpunkt und die Tage, an
denen er vorkam, jeweils mit deiner anonymen Kontokennung, sowie Tagessummen ohne Kontobezug. Außerdem werten wir die Zähler und das
Kostenprotokoll, die wir für die Kontingente deines Abos und den Schutz vor Missbrauch ohnehin führen (siehe 3.4), zusammengefasst aus:
z. B. wie viele Bilder und Teile im Schnitt je Nutzerin anfallen, wie viele Konten nahe an ihren Grenzen sind und wie lange es bis zu
einem Schritt dauert. Dafür werden keine zusätzlichen Daten erhoben; die Auswertung dient dazu, Funktionen und Preise anzupassen. **Keine Fotos, keine Schrankinhalte, keine eingegebenen Texte, kein Ort,
keine Werbe-ID, keine Weitergabe an Dritte und keine Analyse- oder Werbedienste anderer Anbieter.**

Du kannst die Nutzungsstatistik jederzeit ausschalten (Einwilligungsdialog bzw. Profil → Datenschutz → „Nutzung anonym auswerten“);
dann sendet die App keine Schritte mehr. Aktive Tage und Abo-Ereignisse fallen beim Betrieb des Servers ohnehin an und werden nur
gezählt. Aktive Tage werden nach 400 Tagen gelöscht, alles mit Kontobezug spätestens mit dem Konto; Tagessummen bleiben ohne Kontobezug.

- Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an einer nützlichen, wirtschaftlich tragfähigen App) und
  § 25 Abs. 2 Nr. 2 TDDDG für das Senden aus der App.

### 3.21 Angebote von Shop-Partnern (erst aktiv, wenn freigeschaltet)

Unter „Was dir fehlt“ kann die App passende Produkte von Shops zeigen, die uns bei einem Kauf eine Provision zahlen. Jedes Angebot ist als
„Anzeige“ gekennzeichnet. Welche Teile dir fehlen, berechnet die App auf deinem Gerät. An unseren Server gehen dafür nur die Kennungen der
fehlenden Basics (z. B. „Trenchcoat“), dein Land aus den Geräteeinstellungen und Damen/Herren; wir speichern diese Anfrage nicht. Produktbilder
laden wir über unseren eigenen Server, sodass der Shop vor dem Antippen nichts über dich erfährt.

Tippst du auf ein Angebot, zählen wir den Klick als Tagessumme ohne Bezug zu deinem Konto und öffnen den Shop über einen Partner-Link in
deinem Browser. Der Link enthält nur, zu welchem Basic das Angebot gehörte, nichts über dich. Ab dann verarbeiten der Shop und sein
Partnernetzwerk Daten in eigener Verantwortung (z. B. IP-Adresse, Cookies zur Zuordnung des Kaufs); es gelten deren Datenschutzhinweise. Wir
erfahren vom Netzwerk nur, dass und in welcher Höhe eine Provision angefallen ist, nicht, wer gekauft hat. „Echt anziehen“ nutzt die
Shop-Anprobe mit dem Produktbild.

- Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der Finanzierung der App).

### 3.22 Freunde, Gruppen und Outfit-Fragen (erst aktiv, wenn freigeschaltet)

Du kannst Outfits an Freunde, an Gruppen oder per Link schicken und eine kurze Antwort bekommen („Freunde fragen“). Dabei verarbeiten wir:

- den **Namen**, den du dafür angibst (Vorname oder Spitzname, frei wählbar), und wann du den Regeln fürs Teilen zugestimmt hast,
- **mit wem du verbunden bist**, offene Anfragen, Gruppen (Name und Mitglieder) und wen du blockiert hast. Auf dein Adressbuch greifen wir
  nicht zu; Verbindungen entstehen nur über einen Einladungscode (7 Tage gültig, einmal einlösbar, gespeichert nur als Hash) oder eine Anfrage
  in einer gemeinsamen Gruppe,
- jedes **Outfit, das du schickst**: die freigestellten Bilder der Teile, ihre Art (z. B. „Schuhe“) und deine Frage. Tagebuch, Preise, Marken und
  der übrige Schrank werden nicht geteilt. Dein persönliches Studio-Modell (ein KI-Bild von dir) schicken wir nur mit, wenn du beim
  Senden „Mein Modell“ wählst,
- **Antworten** (Herz, „Lieber anders“ mit Tipp, Wahl zwischen Outfits, kurze Nachricht) und ob du ein Outfit schon gesehen hast.

Wer sieht was: Direkt Gefragte sehen das Outfit und ihre eigene Antwort. In einer Gruppe sehen alle Mitglieder die Outfits und Antworten der
Gruppe; du bist nur nach deiner Zustimmung dabei. Einen Link kann jeder öffnen, der ihn hat, auch ohne App. Auf dieser Seite setzen wir
ein technisch notwendiges Cookie (zufällige Kennung, damit jede Person einmal antwortet und ihre Antwort ändern kann) und nutzen einen Hash der
IP-Adresse gegen Massenklicks. Die Seite lädt keine Skripte und keine Inhalte Dritter.

**Mitteilungen aufs Handy** (z. B. „Lena fragt dich“) schicken wir nur, wenn du sie erlaubst. Dafür speichern wir eine Push-Adresse deines
Geräts und deine Sprache und übergeben Mitteilungen an Expo (650 Industries, USA), das sie über Apple bzw. Google zustellt. Die Mitteilung
enthält den Namen der Person und die Frage, keine Bilder.

**Meldungen:** Meldest du ein Outfit oder eine Antwort, speichern wir den Inhalt in Auszügen, den Grund und die beteiligten Konten, um die
Meldung zu prüfen (bei Links einen Hash statt eines Kontos). Die gemeldete Person erfährt nicht, wer gemeldet hat.

Outfits, Bilder und Antworten löschen wir nach 7 Tagen, beim Zurückziehen sofort; Meldungen nach 90 Tagen; Push-Adressen, wenn sie nicht mehr
gültig sind, spätestens 180 Tage nach dem letzten Abgleich. Mit deinem Konto löschen wir Namen, Verbindungen, eigene Gruppen, Outfits und Antworten.

- Rechtsgrundlagen: Art. 6 Abs. 1 lit. b DSGVO (Funktion, die du selbst nutzt), lit. a (Mitteilungen, jederzeit in den Geräteeinstellungen
  widerrufbar), lit. f (Schutz vor Missbrauch, Prüfung von Meldungen), § 25 Abs. 2 TDDDG (Cookie der Antwortseite).

## 4. Empfänger und Übermittlung in Drittländer

Empfänger sind ausschließlich die oben genannten Dienstleister: Cloudflare, Anthropic, Google, RevenueCat, Sentry, Expo, Open-Meteo, Brevo, GitHub (nur Fehlermeldungen),
sowie Apple bzw. Google als Stores und – nur beim Marktplatz – Stripe und die jeweilige Vertragspartnerin. Wenn du deinen Schrank
mit einer Person verknüpfst (3.18), sieht diese Person, was du für sie freigibst, und eure Kinderprofile (3.19).
Outfits, die du an Freunde, Gruppen oder per Link schickst (3.22), sehen die Personen, die du dafür auswählst.

Einige Anbieter haben ihren Sitz in den USA oder verarbeiten Daten dort. Die Übermittlung stützt sich auf den
**Angemessenheitsbeschluss der EU-Kommission zum EU-US Data Privacy Framework** (Art. 45 DSGVO), soweit der Anbieter zertifiziert ist,
und im Übrigen auf **Standardvertragsklauseln** (Art. 46 Abs. 2 lit. c DSGVO).

## 5. Speicherdauer

- Gerätedaten: bis du sie löschst oder die App deinstallierst.
- Konto auf dem Server: bis du das Konto löschst.
- Cloud-Sicherung: bis du sie oder dein Konto löschst.
- Abstimmungen: Bilder und Stimmen 7 Tage, Endergebnis weitere 30 Tage.
- Partner-Verknüpfung: geteilter Schrank, bis du das Teilen ausschaltest oder die Verknüpfung endet; Vorschläge höchstens 30 Tage; Einladungscode 7 Tage.
- Outfit-Fragen an Freunde, Gruppen oder per Link: Bilder und Antworten 7 Tage; Einladungen 7 Tage; Meldungen 90 Tage; Name, Verbindungen und Gruppen, bis du sie oder dein Konto löschst.
- Fehlermeldungen aus der App: 180 Tage, spätestens mit dem Konto.
- Kinderprofile: bis du das Profil entfernst oder dein Konto löschst.
- Warteliste: bis zur Abmeldung, spätestens 6 Monate nach der Start-Nachricht.
- Neuigkeiten per E-Mail: bis zum Widerruf oder zur Kontolöschung; unbestätigte Adressen 7 Tage.
- Nutzungsstatistik: aktive Tage 400 Tage, Schritte mit Kontobezug bis zur Kontolöschung, Tagessummen ohne Kontobezug unbefristet.
- Besucherzählung der Website und Google Analytics: 14 Monate.
- Missbrauchsprotokoll: 90 Tage. Hashes bekannter Geräte: solange es kostenlose Kontingente gibt.
- KI-Anbieter: siehe 3.3. Abrechnungsdaten: gesetzliche Fristen (bis zu 10 Jahre).

## 6. Deine Rechte

Du hast das Recht auf Auskunft (Art. 15), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung (Art. 18), Datenübertragbarkeit
(Art. 20) und Widerspruch gegen Verarbeitungen auf Grundlage berechtigter Interessen (Art. 21 DSGVO). Eine Einwilligung kannst du
jederzeit mit Wirkung für die Zukunft widerrufen (Art. 7 Abs. 3 DSGVO).

Viele Rechte kannst du direkt in der App ausüben: **Konto löschen** (Profil → Konto), **Cloud-Sicherung löschen**, **Einwilligung zur
KI-Nutzung widerrufen** (Profil → Datenschutz). Kontolöschung ohne App: Anleitung unter https://tuckly.de/konto-loeschen. Eine Kopie deiner auf unserem Server gespeicherten Daten erhältst du auf Anfrage per E-Mail. Weil wir dich nicht namentlich kennen, nenne bei
Anfragen per E-Mail bitte deine Kontokennung (Profil → Konto).

Du kannst dich bei einer Datenschutz-Aufsichtsbehörde beschweren, z. B. bei der für uns zuständigen:
Bayerisches Landesamt für Datenschutzaufsicht (BayLDA), Promenade 18, 91522 Ansbach, www.lda.bayern.de.

### Widerspruchsrecht (Art. 21 DSGVO)

**Verarbeiten wir Daten auf Grundlage berechtigter Interessen (Art. 6 Abs. 1 lit. f DSGVO), etwa beim Missbrauchsschutz, bei der
Gerätebindung der kostenlosen Kontingente, bei der Nutzungsstatistik oder bei Absturzberichten, kannst du jederzeit aus Gründen, die sich aus deiner besonderen Situation ergeben,
widersprechen. Wir verarbeiten die Daten dann nicht mehr, es sei denn, wir können zwingende schutzwürdige Gründe nachweisen, die deine
Interessen überwiegen, oder die Verarbeitung dient der Geltendmachung, Ausübung oder Verteidigung von Rechtsansprüchen. Absturzberichte
und Nutzungsstatistik kannst du direkt in der App ausschalten; für alles andere genügt eine E-Mail an support@tuckly.de.**

## 7. Pflicht zur Bereitstellung, keine automatisierten Entscheidungen

Du musst uns keine Daten geben. Ohne die Einwilligung zur Übermittlung an die KI-Dienste lässt sich Tuckly allerdings nicht nutzen
(siehe 3.3); bereits gespeicherte Schrankdaten bleiben auf deinem Gerät. Outfit-Vorschläge, Preisschätzungen und Kaufberatung sind Empfehlungen; es gibt keine
automatisierte Entscheidung mit rechtlicher oder ähnlich erheblicher Wirkung im Sinne von Art. 22 DSGVO.

## 8. Kinder

Tuckly richtet sich an Personen ab 16 Jahren. Wir erheben wissentlich keine Daten von jüngeren Kindern.

## 9. Sicherheit

Alle Verbindungen sind verschlüsselt (TLS). Zugangsschlüssel liegen im sicheren Speicher des Geräts, auf dem Server nur als Hash.
Wir halten den Zugriff auf Serverdaten auf das Nötigste beschränkt.

## 10. Änderungen

Wir passen diese Erklärung an, wenn sich die App oder die Rechtslage ändert. Die aktuelle Fassung findest du immer in der App
(Profil → Rechtliches) und unter https://tuckly.de/datenschutz.
