> **ENTWURF** – Antworten für die Datenschutz-Formulare der Stores, abgeleitet aus dem Code (Stand 13.12.2026, nach PR 43).
> Vor dem Einreichen mit dem dann aktuellen Code abgleichen (insbesondere Sentry/RevenueCat, die gerade eingebaut werden).

# Store-Datenschutzangaben für Tuckly

URLs für beide Stores:
- Datenschutzerklärung: https://tuckly.de/datenschutz
- Nutzungsbedingungen: https://tuckly.de/nutzungsbedingungen (Apple: „License Agreement“ → eigene EULA-URL oder Apple-Standard-EULA)
- Konto löschen (Google verlangt eine **Web-Adresse**, über die man die Löschung auch ohne App anstoßen kann):
  https://tuckly.de/konto-loeschen – **muss die Landingpage noch bekommen** (Anleitung „Profil → Konto → Konto löschen“ + Formular/Mail
  an support@tuckly.de mit Kontokennung).

## Google Play – „Datensicherheit“

Allgemeine Fragen:
| Frage | Antwort |
|---|---|
| Erhebt oder teilt die App erforderliche Nutzerdatentypen? | Ja |
| Werden alle Nutzerdaten bei der Übertragung verschlüsselt? | Ja (nur HTTPS) |
| Können Nutzer die Löschung ihrer Daten anfordern? | Ja (in der App + Web-Link oben) |
| Konto-Erstellung | „Meine App erlaubt das Erstellen eines Kontos“ → anonymes Konto, automatisch, ohne Anmeldedaten. Methode: „Andere“ (anonym) |
| Unabhängige Sicherheitsprüfung (MASA) | Nein |

Datentypen (Erhoben = verlässt das Gerät; „Geteilt“ = an Dritte, **außer** Auftragsverarbeiter, die in unserem Auftrag handeln – nach
Google-Definition gilt Weitergabe an Dienstleister nicht als „Teilen“):

| Kategorie → Datentyp | Erhoben | Geteilt | Optional? | Zwecke |
|---|---|---|---|---|
| Fotos und Videos → **Fotos** | Ja | Nein | Erforderlich (ohne KI-Einwilligung ist die App nicht nutzbar) | App-Funktionen |
| Personenbezogene Daten → **Sonstige Infos** (KI-Modell aus eigenem Foto, optional Foto von hinten) | Ja | Nein | Optional | App-Funktionen |
| App-Aktivitäten → **Sonstige nutzergenerierte Inhalte** (Schrank-Sicherung, Stil-Chat-Nachrichten, Abstimmungsfragen, Fehlermeldungen mit Screenshot, Inserate, geteilter Schrank und Vorschläge bei Partner-Verknüpfung, Outfits, Fragen und Antworten an Freunde) | Ja | Nein | Optional | App-Funktionen |
| App-Aktivitäten → **Andere Aktionen** (Zähler für Kontingente, Trage-Log in der Sicherung, letzter Kontakt der App, Zahl aussortierter Teile) | Ja | Nein | Erforderlich | App-Funktionen, Analysen, Betrugsprävention/Sicherheit |
| Nachrichten → **E-Mails** (weitergeleitete Bestell- und Buchungsmails, nur wenn Funktion aktiv; aus Buchungen bleiben nur Ort und Daten bis zur Abholung, max. 30 Tage) | Ja, **flüchtig verarbeitet** | Nein | Optional | App-Funktionen |
| Personenbezogene Daten → **E-Mail-Adresse** (freiwillig für Neuigkeiten per E-Mail, Double-Opt-in) | Ja | Nein | Optional | Entwickler-Kommunikation, Marketing |
| Finanzinformationen → **Kaufverlauf** (Abo und Einmalkäufe wie Anproben-Paket oder Abo-Gutschein, über RevenueCat) | Ja | Nein | Optional | App-Funktionen, Kontoverwaltung |
| Finanzinformationen → **Zahlungsinformationen** (nur Marktplatz, über Stripe) | erst mit Marktplatz | Nein | Optional | App-Funktionen |
| Personenbezogene Daten → **Adresse** (nur Marktplatz-Versand) | erst mit Marktplatz | Ja (an Verkäuferin) | Optional | App-Funktionen |
| Gerät oder andere IDs → **Geräte-/sonstige IDs** (anonyme Konto-ID, gehashte Android-ID) | Ja | Nein | Erforderlich | App-Funktionen, Betrugsprävention/Sicherheit, Kontoverwaltung |
| App-Infos und -Leistung → **Absturzprotokolle**, **Diagnose** (Sentry) | Ja | Nein | Optional (abschaltbar) | Analyse (Stabilität) |
| App-Aktivitäten → **App-Interaktionen** (anonyme Nutzungsstatistik auf eigenem Server: erreichte Schritte und Tage der Nutzung je Funktion, aktive Tage, Abo-Ereignisse; zusammengefasste Auswertung der Kontingent-Zähler) | Ja | Nein | Optional (abschaltbar) | Analyse |
| Standort → **Ungefährer Standort** | **Nein** – keine Geräteortung; der Ort wird von Hand gewählt und direkt an Open-Meteo geschickt. [[Vorsichtshalber prüfen, ob Google den getippten Ort als „ungefähr“ wertet; wenn unsicher: „Ungefährer Standort, optional, App-Funktionen“ angeben.]] | | | |
| Kalender | **Nein** – wird nur auf dem Gerät gelesen |

Nicht erhoben: Name, E-Mail-Adresse (außer Support-Mails und freiwillig „Neuigkeiten per E-Mail“), Telefonnummer, Kontakte, Gesundheit, Web-Verlauf (die Erweiterung sendet nur
die eine Seite, die man per Rechtsklick wählt → unter „Sonstige nutzergenerierte Inhalte“), Werbe-ID.

Weitere Play-Formulare:
- **Partner-Verknüpfung:** Teil-Bilder und Name gehen nur an die eine Person, mit der sich die Nutzerin selbst verbindet
  (nutzerinitiiert, zählt bei Play nicht als „Weitergabe an Dritte“). Name = „Personenbezogene Daten → Name“ (optional, App-Funktionen)
  in beiden Stores ergänzen. „Nutzer können interagieren“ = Ja (Vorschläge mit kurzer Nachricht zwischen zwei verbundenen Konten).
- **Freunde und Gruppen (aus, siehe `docs/freunde.md`):** Vor dem Einschalten in beiden Stores ergänzen: „Name“ (optional, App-Funktionen),
  „Geräte-/sonstige IDs“ bzw. „Geräte-ID“ auch für die Push-Adresse. Outfits gehen nur an Personen, die die Nutzerin auswählt
  (nutzerinitiiert). Fragebogen Altersfreigabe: „Nutzer können interagieren“ und „Inhalte teilen“ = Ja. Nutzergenerierte Inhalte (Play-Richtlinie
  „UGC“, Apple 1.2): Zustimmung zu den Regeln, Wortfilter, Melden, Blockieren und Prüfung innerhalb von 24 Stunden sind gebaut; im Review erwähnen.
- **Kinderprofile (Familie/Premium):** Name, Geburtstag, Kleidergröße und Stückliste eines Kindes, von den Eltern eingetragen; kein Foto, kein Konto für das Kind, keine KI. Zählt zu „Sonstige nutzergenerierte Inhalte“ bzw. „Andere Benutzerinhalte“ (optional, App-Funktion), geht nur an den verknüpften Elternteil. Die App richtet sich an Erwachsene (nicht „für Kinder“ einstufen); in den Formularen zusätzlich „Name“ und „Geburtsdatum“ (Sonstige personenbezogene Daten) als optional erhoben angeben.
- **Werbe-ID:** Nein. Inhalte enthalten keine Werbung.
- **Shop-Partner in „Was dir fehlt“ (aus):** Vor dem Einschalten in der Play Console „Enthält Werbung“ auf Ja prüfen (gekennzeichnete Partner-Angebote).
  Neue Daten entstehen nicht: Klicks werden nur als Tagessumme ohne Konto gezählt, an Shops geht nichts über die Nutzerin.
- **Zielgruppe:** 16+ (nicht für Kinder). Altersfreigabe-Fragebogen (IARC): keine Gewalt; Nutzer interagieren nur über Abstimmungs-Links
  und Marktplatz (wenn aktiv) → „Nutzer können interagieren“ dann auf Ja.
- **Berechtigungen begründen:** Kamera/Fotos (Kleidung fotografieren), Kalender lesen (Anlässe vorschlagen, nur lokal),
  Benachrichtigungen (lokale Erinnerungen).
- **KI-generierte Inhalte:** Play-Richtlinie für generative KI → Meldemöglichkeit für anstößige KI-Ergebnisse in der App nötig
  → gebaut (PR 45): „KI-generiert“-Kennzeichnung, Antippen öffnet Meldung per Mail an support@tuckly.de. Im Review erwähnen.

## Apple App Store – „App-Datenschutz“ (Privacy Nutrition Label)

Tracking: **Nein** (kein App Tracking Transparency nötig).

| Datentyp | Mit der Identität verknüpft? | Zweck |
|---|---|---|
| Benutzerinhalte → **Fotos oder Videos** | Ja (anonyme Konto-ID) | App-Funktionalität |
| Benutzerinhalte → **Andere Benutzerinhalte** (Sicherung, Chat, Abstimmung, Inserate, Partner-Verknüpfung, Outfit-Fragen an Freunde) | Ja | App-Funktionalität |
| Benutzerinhalte → **E-Mails oder Textnachrichten** (Bestellmails, wenn aktiv) | Ja | App-Funktionalität |
| Kennungen → **Benutzer-ID** | Ja | App-Funktionalität |
| Kontaktinformationen → **E-Mail-Adresse** (freiwillig, Neuigkeiten per E-Mail) | Ja | Marketing durch Entwickler |
| Kennungen → **Geräte-ID** (Hash der iOS-Geräte-Kennung) | Ja | App-Funktionalität (Betrugsschutz kostenlose Kontingente) |
| Käufe → **Kaufverlauf** (Abo, Einmalkäufe, Gutscheine) | Ja | App-Funktionalität |
| Nutzungsdaten → **Produktinteraktion** (anonyme Nutzungsstatistik auf eigenem Server, abschaltbar; letzter Kontakt der App, Zahl aussortierter Teile, Nutzung je Funktion, zusammengefasste Auswertung der Kontingent-Zähler) | Ja (anonyme Konto-ID) | Analysen |
| Diagnose → **Absturzdaten**, **Sonstige Diagnosedaten** | Ja (Konto-ID wird mitgeschickt) [[oder Nein, falls Sentry ohne Konto-ID konfiguriert wird]] | App-Funktionalität |
| Kontaktinformationen → **Physische Adresse**, Finanzinfos → **Zahlungsinfo** | erst mit Marktplatz | App-Funktionalität |

Nicht erhoben: Standort (Ort wird manuell gewählt; Apple: „nicht erhoben“, da keine Gerätestandortdaten), Kontakte, Gesundheit, Browserverlauf, Suchverlauf, Nutzungsdaten für Werbung.

Weitere Apple-Punkte:
- **Richtlinie 5.1.2(i) (seit Nov. 2025):** Weitergabe personenbezogener Daten an Drittanbieter-KI muss klar offengelegt und vorher
  eingewilligt werden → der Einwilligungsdialog nennt Anthropic und Google ausdrücklich. In den Review-Notizen darauf hinweisen.
- **5.1.1(v) Konto löschen:** in der App vorhanden (Profil → Konto).
- **Abo-Infos (3.1.2):** Paywall muss Preis, Laufzeit, automatische Verlängerung und Links zu Datenschutz + Nutzungsbedingungen zeigen;
  Nutzungsbedingungen-Link auch in der App-Beschreibung oder im EULA-Feld.
- **Privacy Manifest** (`PrivacyInfo.xcprivacy`): Required-Reason-APIs (UserDefaults, Dateizeitstempel …) deklarieren; Expo erzeugt
  das aus `app.json` → `ios.privacyManifests`. [[Mit dem Store-Build-Thread abstimmen.]]
