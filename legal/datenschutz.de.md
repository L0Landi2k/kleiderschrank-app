> **ENTWURF – nicht veröffentlichen, bevor eine Anwältin/ein Anwalt oder ein Rechtstext-Dienst geprüft hat.**
> Platzhalter stehen in `[[ … ]]`. Abschnitte mit „(erst aktiv, wenn …)“ betreffen Funktionen, die beim Start noch ausgeschaltet sind;
> sie können bis zur Freischaltung stehen bleiben oder herausgenommen werden. Stand des Entwurfs: 13.12.2026.

# Datenschutzerklärung für die App Tuckly

Stand: [[Datum der Veröffentlichung]]

Diese Erklärung gilt für die App „Tuckly: Smarter Kleiderschrank“ (Android, iOS, Web-Version), die Browser-Erweiterung
„Tuckly – An Anprobe senden“, die öffentlichen Abstimmungsseiten unter `[[https://tuckly.de/p/…]]` und die Website tuckly.de.

## 1. Verantwortlicher

ModernMasterpieces – Inhaber Andreas Eßer
(Tuckly ist eine Marke und ein Angebot von ModernMasterpieces)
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
und -Laufzeit, Beginn der Testphase, Zählerstände (z. B. Zahl der erkannten Teile, Anproben) und die Kosten der KI-Aufrufe.

Damit die kostenlose Testphase nur einmal je Gerät genutzt werden kann, übermittelt die App eine Gerätekennung
(Android: Android-ID; iOS: eine zufällige, nur auf diesem Gerät gespeicherte Kennung). Auf dem Server speichern wir davon **nur einen
nicht umkehrbaren Hash**. Dieser Hash bleibt auch nach einer Kontolöschung in einer Liste „Gerät hatte bereits eine Testphase“
(ohne Bezug zu Kontodaten) erhalten, damit Testphase und Einladungsbonus nicht durch Löschen und Neuanlegen mehrfach genutzt werden.

- Zweck: Bereitstellung der App, Abrechnung der Kontingente, Missbrauchsschutz.
- Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Vertrag/Nutzung der App); für die Testphasen-Sperre Art. 6 Abs. 1 lit. f DSGVO
  (berechtigtes Interesse, die kostenlose Testphase vor Mehrfachnutzung zu schützen). Der Zugriff auf die Gerätekennung erfolgt
  nach § 25 Abs. 2 Nr. 2 TDDDG, weil er für den von dir gewünschten Dienst unbedingt erforderlich ist.
  [[Prüfhinweis: ob § 25 Abs. 2 Nr. 2 TDDDG für die Testphasen-Sperre trägt oder eine Einwilligung nötig ist, juristisch klären.]]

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
| Studio-Modell / persönliches Modell | **ein Foto von dir** (Ganzkörper), daraus erzeugtes Modellbild | Google |
| Teil dem Modell anziehen, Anprobe | Modellbild (Standard-Modell oder dein persönliches), Bilder der Teile | Google |
| Shop-Anprobe / Kaufberatung | Screenshot oder Produktbild aus einem Shop, Kurzbeschreibung deines Schranks (Kategorien, Farben, Stile – keine Fotos) | Anthropic, Google |
| Stil-Chat | deine Nachrichten, Kurzbeschreibung deines Schranks und Stilprofils | Anthropic |
| Bestellmail-Import (3.8) | Text der weitergeleiteten Bestellmail | Anthropic |

**Fotos von dir:** Ein Ganzkörperfoto ist ein besonders persönliches Datum. Es kann Rückschlüsse etwa auf Aussehen, Körperform oder
(z. B. durch Kleidung oder Hilfsmittel) auf Religion oder Gesundheit zulassen. Wir verwenden es **ausschließlich**, um dein persönliches
Anprobe-Modell zu erzeugen und Kleidung darauf anzuziehen. Es findet **keine biometrische Identifizierung** statt. Wenn du kein eigenes
Foto hochladen möchtest, kannst du das mitgelieferte Standard-Modell nutzen.

- Rechtsgrundlage: Deine **Einwilligung** nach Art. 6 Abs. 1 lit. a DSGVO. Die App fragt zwei Einwilligungen getrennt ab:
  1. **Fotos deiner Kleidung an die KI-Dienste** (Erkennen, Shop-Fotos, Anziehen) – beim ersten Start. Weil die KI der Kern der App
     ist, lässt sich Tuckly ohne diese Einwilligung nicht nutzen.
     [[Prüfhinweis: Kopplungsverbot Art. 7 Abs. 4 DSGVO – trägt „für den Kern der Leistung erforderlich“? Juristisch bestätigen.]]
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
  - Mit beiden Anbietern besteht ein Auftragsverarbeitungsvertrag (Art. 28 DSGVO). [[Prüfen und abschließen: Anthropic DPA, Google
    „Data Processing Addendum“ für die Gemini API – Rolle (Auftragsverarbeiter) bestätigen.]]
- Unser Server speichert die Bilder bei der Weiterleitung an die KI-Dienste **nicht**; er zählt nur Kosten und Kontingent.
  (Gespeichert werden Bilder nur in den Funktionen, die das ausdrücklich beschreiben: Cloud-Sicherung, Shop-Eingang, Abstimmung, Marktplatz.)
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
  [[Speicherort D1/R2 prüfen; wenn möglich „EU jurisdiction“ für R2 bzw. Standorthinweis für D1 einstellen.]]

### 3.5 Abos und Käufe (Apple, Google, RevenueCat)

Abos kaufst du über den App Store (Apple) bzw. Google Play. Die Zahlung wickeln Apple bzw. Google ab; wir erhalten **keine
Zahlungsdaten** (keine Karten- oder Kontonummern). Zur Verwaltung der Abos nutzen wir **RevenueCat, Inc.** (USA). RevenueCat erhält von
der App deine anonyme Kontokennung und die Kaufbelege der Stores und meldet uns Abo-Stufe, Laufzeit, Preis und Erstattungen.

- Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Vertrag), Art. 6 Abs. 1 lit. c DSGVO (steuerliche Aufbewahrung).
- Auftragsverarbeitungsvertrag mit RevenueCat. [[abschließen]]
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

Du kannst Bestellbestätigungen an deine persönliche Tuckly-Adresse (z. B. `schrank-…@[[mail.tuckly.de]]`) weiterleiten. Die Mail wird
über **Cloudflare Email Routing** empfangen, einmalig ausgewertet (strukturierte Shop-Daten bzw. Anthropic Claude, um Artikel,
Bilder und Produktlinks zu finden) und **nicht gespeichert**. Wir behalten nur ein kurzes Protokoll (Zeit, Shop, Anzahl erkannter Teile,
höchstens die letzten 20 Einträge) und die gefundenen Produktbilder/-angaben in deinem Eingang, bis du sie übernimmst oder löschst.
Bitte leite nur Mails weiter, die du selbst erhalten hast. Die Adresse kannst du jederzeit löschen oder neu erzeugen.

- Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO.

### 3.9 Abstimmung „Welches Outfit?“ und Einladungen (erst aktiv, wenn freigeschaltet)

Wenn du eine Abstimmung startest, laden wir die **freigestellten Bilder der ausgewählten Teile** (keine Fotos von dir) und deine Frage
hoch und erzeugen eine öffentliche Seite mit zufälliger Adresse. Jeder mit dem Link kann sie sehen und abstimmen. Nach 7 Tagen
löschen wir Bilder und Einzelstimmen; das Endergebnis bleibt für dich noch 30 Tage sichtbar.

Abstimmende: Auf der Abstimmungsseite setzen wir ein technisch notwendiges Cookie (zufällige Kennung), damit jede Person nur einmal
abstimmt, und speichern einen Hash der IP-Adresse gegen Massenklicks. Die Seite lädt keine Skripte, keine Schriftarten oder Inhalte
Dritter und setzt keine Tracking-Cookies. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO, § 25 Abs. 2 Nr. 2 TDDDG.

Einladungscode: Wir speichern, wer wen eingeladen hat (Kontokennungen) und gehashte Gerätekennungen, damit ein Bonus je Gerät nur einmal
vergeben wird.

### 3.10 Marktplatz (erst aktiv, wenn freigeschaltet)

Wenn du Teile verkaufst oder kaufst, verarbeiten wir Inserate (Bilder, Beschreibung, Preis, Merkmale), Bestellungen, Nachrichten zwischen
Käufer und Verkäufer, Reklamationen samt Fotos, Bewertungen sowie Verwarnungen und Sperren (mit Begründung). Zahlungen und Auszahlungen
laufen über **Stripe Payments Europe, Ltd.** (Stripe Connect); Stripe erhebt dafür Name, Anschrift, Bankverbindung und ggf.
Identitätsnachweise der Verkäufer in eigener Verantwortung. Für den Versand teilen wir der verkaufenden Person die Lieferanschrift
der kaufenden Person mit. [[Ablauf Lieferadresse festlegen und hier genau beschreiben.]]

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

Erinnerungen (z. B. abends „Was ziehst du morgen an?“) sind **lokale Benachrichtigungen** auf deinem Gerät. Wir nutzen keinen
Push-Dienst und speichern keine Push-Token.

### 3.14 Absturz- und Fehlerberichte (Sentry)

Damit wir Fehler beheben können, sendet die App bei einem Absturz oder Fehler einen Bericht an **Sentry** (Functional Software, Inc.,
USA; Datenspeicherung in der **EU-Region Frankfurt**): Fehlermeldung, technischer Ablauf (Stacktrace), App-Version, Betriebssystem,
Gerätemodell, Zeitpunkt und deine anonyme Kontokennung. **Fotos, Schrankinhalte, eingegebene Texte und IP-Adressen werden nicht
gespeichert**; es gibt keine Bildschirmfotos, keine Leistungsmessung, keine Konsolen-Ausgaben, und Adressen werden ohne Abfrageteil
übertragen. Berichte werden nach [[90]] Tagen gelöscht.

Du kannst Absturzberichte jederzeit ausschalten (Einwilligungsdialog bzw. Profil → Datenschutz → „Absturzberichte senden“).

- Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an einer stabilen, fehlerfreien App).
  [[Prüfen, ob § 25 TDDDG hier eine Einwilligung verlangt; der Schalter ist voreingestellt „an“ – bei Einwilligungspflicht müsste er
  „aus“ starten.]]
- Auftragsverarbeitungsvertrag mit Sentry (Sentry DPA). [[abschließen]]

### 3.15 App-Updates

Die App lädt Aktualisierungen über **Expo Application Services (650 Industries, Inc., USA)**. Dabei werden technisch notwendig
IP-Adresse, App-Version und Plattform übermittelt. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (sichere, aktuelle App).

### 3.16 Support-Anfragen

Wenn du uns schreibst, verarbeiten wir deine E-Mail-Adresse und deine Nachricht zur Bearbeitung (Art. 6 Abs. 1 lit. b bzw. f DSGVO)
und löschen sie, wenn die Anfrage erledigt ist und keine Aufbewahrungspflicht besteht. [[E-Mail-Anbieter nennen.]]

### 3.17 Website tuckly.de

Die Website wird über Cloudflare (Cloudflare Workers) ausgeliefert. Beim Aufruf verarbeitet Cloudflare technisch notwendige
Verbindungsdaten (IP-Adresse, Zeitpunkt, aufgerufene Seite, Browserkennung), um die Seite auszuliefern und vor Angriffen zu schützen
(Art. 6 Abs. 1 lit. f DSGVO). Wir setzen keine Cookies, keine Analyse- oder Werbe-Werkzeuge und laden keine Inhalte von Drittanbietern
(auch keine Schriften); deshalb gibt es kein Einwilligungsbanner. [[Im Cloudflare-Dashboard prüfen, ob Protokolle (Logs/Analytics)
aktiv sind und wie lange sie gespeichert werden.]]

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
Wir löschen deine Adresse, wenn du dich abmeldest, spätestens [[6]] Monate nach der Start-Nachricht.

## 4. Empfänger und Übermittlung in Drittländer

Empfänger sind ausschließlich die oben genannten Dienstleister: Cloudflare, Anthropic, Google, RevenueCat, Sentry, Expo, Open-Meteo, Brevo,
sowie Apple bzw. Google als Stores und – nur beim Marktplatz – Stripe und die jeweilige Vertragspartnerin.

Einige Anbieter haben ihren Sitz in den USA oder verarbeiten Daten dort. Die Übermittlung stützt sich auf den
**Angemessenheitsbeschluss der EU-Kommission zum EU-US Data Privacy Framework** (Art. 45 DSGVO), soweit der Anbieter zertifiziert ist,
und im Übrigen auf **Standardvertragsklauseln** (Art. 46 Abs. 2 lit. c DSGVO). [[Je Anbieter prüfen: DPF-Zertifizierung (Cloudflare,
Google, Anthropic, RevenueCat, Functional Software, 650 Industries) und SCC im jeweiligen DPA.]]

## 5. Speicherdauer

- Gerätedaten: bis du sie löschst oder die App deinstallierst.
- Konto auf dem Server: bis du das Konto löschst. Konten, die [[24]] Monate nicht genutzt wurden und kein Abo haben, löschen wir.
  [[Löschjob noch nicht gebaut – entweder bauen oder Satz streichen.]]
- Cloud-Sicherung: bis du sie oder dein Konto löschst.
- Abstimmungen: Bilder und Stimmen 7 Tage, Endergebnis weitere 30 Tage.
- Warteliste: bis zur Abmeldung, spätestens [[6]] Monate nach der Start-Nachricht.
- Missbrauchsprotokoll: 90 Tage. Hashes von Geräten mit beendeter Testphase: solange die Testphase angeboten wird.
- KI-Anbieter: siehe 3.3. Abrechnungsdaten: gesetzliche Fristen (bis zu 10 Jahre).

## 6. Deine Rechte

Du hast das Recht auf Auskunft (Art. 15), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung (Art. 18), Datenübertragbarkeit
(Art. 20) und Widerspruch gegen Verarbeitungen auf Grundlage berechtigter Interessen (Art. 21 DSGVO). Eine Einwilligung kannst du
jederzeit mit Wirkung für die Zukunft widerrufen (Art. 7 Abs. 3 DSGVO).

Viele Rechte kannst du direkt in der App ausüben: **Konto löschen** (Profil → Konto), **Cloud-Sicherung löschen**, **Einwilligung zur
KI-Nutzung widerrufen** (Profil → Datenschutz). Kontolöschung ohne App: Anleitung unter https://tuckly.de/konto-loeschen. [[Export des Schranks (Art. 20) ist noch nicht gebaut: bis dahin per E-Mail-Anfrage
oder Funktion ergänzen.]] Weil wir dich nicht namentlich kennen, nenne bei
Anfragen per E-Mail bitte deine Kontokennung (Profil → Konto).

Du kannst dich bei einer Datenschutz-Aufsichtsbehörde beschweren, z. B. bei der für uns zuständigen:
Bayerisches Landesamt für Datenschutzaufsicht (BayLDA), Promenade 18, 91522 Ansbach, www.lda.bayern.de.

## 7. Pflicht zur Bereitstellung, keine automatisierten Entscheidungen

Du musst uns keine Daten geben. Ohne die Einwilligung zur Übermittlung an die KI-Dienste lässt sich Tuckly allerdings nicht nutzen
(siehe 3.3); bereits gespeicherte Schrankdaten bleiben auf deinem Gerät. Outfit-Vorschläge, Preisschätzungen und Kaufberatung sind Empfehlungen; es gibt keine
automatisierte Entscheidung mit rechtlicher oder ähnlich erheblicher Wirkung im Sinne von Art. 22 DSGVO.
[[Marktplatz: automatische Sperren prüfen – falls automatisch, Art. 22 und DSA-Begründungspflicht beachten.]]

## 8. Kinder

Tuckly richtet sich an Personen ab 16 Jahren. Wir erheben wissentlich keine Daten von jüngeren Kindern.

## 9. Sicherheit

Alle Verbindungen sind verschlüsselt (TLS). Zugangsschlüssel liegen im sicheren Speicher des Geräts, auf dem Server nur als Hash.
Wir halten den Zugriff auf Serverdaten auf das Nötigste beschränkt.

## 10. Änderungen

Wir passen diese Erklärung an, wenn sich die App oder die Rechtslage ändert. Die aktuelle Fassung findest du immer in der App
(Profil → Rechtliches) und unter https://tuckly.de/datenschutz.
