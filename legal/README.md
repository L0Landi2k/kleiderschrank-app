# Rechtstexte (ENTWÜRFE)

**Alle Texte hier sind Entwürfe** auf Basis des Codes vom 13.12.2026 (nach PR 43). Sie ersetzen keine Rechtsberatung und dürfen erst nach
Prüfung (Anwältin/Anwalt oder Rechtstext-Dienst wie IT-Recht Kanzlei, Händlerbund, eRecht24) veröffentlicht werden.
Platzhalter und Prüfpunkte stehen in `[[ … ]]` – vor der Veröffentlichung muss keiner mehr übrig sein (`grep -n "\[\[" legal/*.md`).

| Datei | Inhalt | Ziel-URL (fest im Einwilligungsdialog verlinkt) |
|---|---|---|
| `datenschutz.de.md` (maßgeblich), `privacy.en.md` | Datenschutzerklärung | https://tuckly.de/datenschutz (EN: `/en/privacy` o. ä.) |
| `nutzungsbedingungen.de.md` (maßgeblich), `terms.en.md` | Nutzungsbedingungen/AGB inkl. Testphase, Abo, Abstimmung, Marktplatz | https://tuckly.de/nutzungsbedingungen |
| `impressum.de.md` (DE + EN) | Impressum | https://tuckly.de/impressum |
| `store-datenschutzangaben.md` | Antworten für Google Play „Datensicherheit“ und Apple „App-Datenschutz“ | – |

Außerdem nötig: **https://tuckly.de/konto-loeschen** (Google Play verlangt eine Web-Seite zur Kontolöschung).

Server: Nach Veröffentlichung `LEGAL_IMPRINT_URL` und `LEGAL_PRIVACY_URL` in `server/wrangler.toml` setzen (Pflicht für Abstimmungsseiten).

## Pflege-Regel

Wer eine Funktion baut, die **neue Daten erhebt, einen neuen Dienstleister nutzt oder Daten länger speichert**, ergänzt im selben PR
die Datenschutzerklärung (DE + EN) und `store-datenschutzangaben.md`. Neue persistierte Daten auf dem Server = Abschnitt 5 (Speicherdauer)
prüfen; Kontolöschung (`server/src/auth.ts`, `deleteAccount`) muss sie mit löschen.

## Offene Punkte für Andreas / die Prüfung

1. ~~Anschrift/Telefon~~ eingetragen: Tuckly läuft über ModernMasterpieces (Inhaber Andreas Eßer, Kleinunternehmer § 19 UStG), bestätigt 13.12.
2. Auftragsverarbeitungsverträge abschließen bzw. annehmen: Cloudflare, Anthropic, Google (Gemini API), RevenueCat, Sentry, Expo.
3. ~~Aufsichtsbehörde~~ eingetragen: BayLDA.
4. Juristisch klären: § 25 TDDDG für Geräte-Kennung (Testphasen-Sperre) und Sentry-Schalter „an“; Widerrufsrecht/§ 356a BGB bei
   Store-Käufen; Kostengrenze „faire Nutzung“ transparent genug; Umsatzsteuer bei Store-Verkäufen (Kleinunternehmer).
5. Noch nicht gebaut, aber im Text angenommen: Export des Schranks (Art. 20), Löschung inaktiver Konten, Meldefunktion für öffentliche
   Inhalte (Abstimmung/Marktplatz). Entweder bauen oder Satz anpassen. Gebaut in PR 45: „Profil → Datenschutz“/„Rechtliches“,
   KI-Kennzeichnung mit Meldung, Widerruf Körperfoto inkl. Cloud-Sicherung, Sentry-Schalter.
6. Kopplung: Ohne KI-Einwilligung ist die App nicht nutzbar (PR 45) – Art. 7 Abs. 4 DSGVO juristisch bestätigen lassen.
