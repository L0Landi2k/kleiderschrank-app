# Rechtstexte (ENTWÜRFE)

**Alle Texte hier sind Entwürfe** auf Basis des Codes vom 13.12.2026 (nach PR 43). Sie ersetzen keine Rechtsberatung und dürfen erst nach
Prüfung (Anwältin/Anwalt oder Rechtstext-Dienst wie IT-Recht Kanzlei, Händlerbund, eRecht24) veröffentlicht werden.
Platzhalter und Prüfpunkte stehen in `[[ … ]]` – vor der Veröffentlichung muss keiner mehr übrig sein (`grep -n "\[\[" legal/*.md`).

| Datei | Inhalt | Ziel-URL (fest im Einwilligungsdialog verlinkt) |
|---|---|---|
| `datenschutz.de.md` (maßgeblich), `privacy.en.md` | Datenschutzerklärung | https://tuckly.de/datenschutz (EN: `/en/privacy` o. ä.) |
| `nutzungsbedingungen.de.md` (maßgeblich), `terms.en.md` | Nutzungsbedingungen/AGB inkl. kostenloser Nutzung, Abo, Abstimmung, Marktplatz | https://tuckly.de/nutzungsbedingungen |
| `impressum.de.md` (DE + EN) | Impressum | https://tuckly.de/impressum |
| `store-datenschutzangaben.md` | Antworten für Google Play „Datensicherheit“ und Apple „App-Datenschutz“ | – |

Außerdem nötig: **https://tuckly.de/konto-loeschen** (Google Play verlangt eine Web-Seite zur Kontolöschung).

Server: Nach Veröffentlichung `LEGAL_IMPRINT_URL` und `LEGAL_PRIVACY_URL` in `server/wrangler.toml` setzen (Pflicht für Abstimmungsseiten).

## Pflege-Regel

Wer eine Funktion baut, die **neue Daten erhebt, einen neuen Dienstleister nutzt oder Daten länger speichert**, ergänzt im selben PR
die Datenschutzerklärung (DE + EN) und `store-datenschutzangaben.md`. Neue persistierte Daten auf dem Server = Abschnitt 5 (Speicherdauer)
prüfen; Kontolöschung (`server/src/auth.ts`, `deleteAccount`) muss sie mit löschen.

## Stand (13.12.2026)

Texte sind ohne Platzhalter und können auf tuckly.de gerendert werden. Anbieter: Andreas Eßer, ModernMasterpieces (Kleinunternehmer
§ 19 UStG), Tuckly = Marke. Abgeglichen mit: IHK-Merkblättern zum Impressum (§ 5 DDG, Name ohne „Inhaber“, W-IdNr.), Wegfall der
OS-Plattform (kein Link mehr seit 20.07.2025), Art. 13/21 DSGVO (Widerspruchsrecht getrennt hervorgehoben), § 309 Nr. 9 BGB
(Verlängerung nach Store-Bedingungen statt eigener Laufzeitregel), § 327f BGB (Aktualisierungen), Vertragssprache.
Die Shop-Texte von ModernMasterpieces sind Shopify-Standardtexte und taugten nur für die Impressumsdaten.

**Keine anwaltliche Prüfung erfolgt.** Vor dem breiten Start (spätestens vor Store-Freigabe) prüfen lassen, z. B. IT-Recht Kanzlei
(Rechtstexte für Apps mit Abmahnschutz) oder Händlerbund.

## Prüfpunkte für die anwaltliche Prüfung

1. § 25 Abs. 2 Nr. 2 TDDDG: reicht er für den Geräte-Hash (Gerätebindung der kostenlosen Kontingente) und für Sentry mit Schalter „an“, oder braucht es
   eine Einwilligung (dann Schalter standardmäßig aus)?
   Gleiche Frage für die anonyme Nutzungsstatistik (Datenschutz 3.20, Schalter „Nutzung anonym auswerten“, Standard an): reicht § 25 Abs. 2 Nr. 2
   TDDDG, oder braucht es eine Einwilligung nach § 25 Abs. 1 (dann Schalter im Einwilligungsdialog ohne Vorauswahl)?
2. Kopplungsverbot Art. 7 Abs. 4 DSGVO: App ohne KI-Einwilligung nicht nutzbar (PR 45).
3. Widerrufsrecht und § 356a BGB (Widerrufsbutton) bei Abos über App Store/Google Play; § 309 Nr. 9 BGB bei Jahresabos.
4. „Faire Nutzung“/Kostengrenze transparent genug (§ 307 Abs. 1 S. 2 BGB)?
5. Umsatzsteuer: bei Store-Verkäufen ist Apple/Google meist leistender Unternehmer; Kleinunternehmergrenze inkl. Marktplatz-Gebühren
   im Blick behalten (Steuerberatung).
6. Wenn später Store-Probeabos (RevenueCat) automatisch in ein Abo übergehen: § 4 AGB anpassen und Übergang vor Kauf anzeigen.
7. Marktplatz (vor Freischaltung): Art. 22 DSGVO/DSA bei automatischen Sperren, Weitergabe der Lieferanschrift, DAC7.
8. Datenschutz 3.20 (Dez 2026): Reicht Art. 6 Abs. 1 lit. f DSGVO dafür, die für Kontingente und Kostenschutz ohnehin geführten Zähler und
   das Kostenprotokoll zusammengefasst für Preis- und Funktionsplanung auszuwerten (Zweckänderung, Art. 6 Abs. 4), und für die Tage der Nutzung
   je Funktion mit Kontokennung (Löschung nach 400 Tagen)?

## Noch zu erledigen (kein Rechtsrat nötig)

- Andreas: DE456191746 als USt-IdNr. eingetragen (13.12.). Falls es die W-IdNr. ist, Bezeichnung anpassen (W-IdNr. hat i. d. R. den Zusatz -00001).
- Datenverarbeitungsbedingungen in den Konten bestätigen, wo sie nicht automatisch gelten (Anthropic, Google AI Studio, Cloudflare,
  RevenueCat, Sentry, Expo, Brevo, Zoho).
- Store-Angaben (`store-datenschutzangaben.md`) beim Einreichen mit dem dann aktuellen Code abgleichen.
