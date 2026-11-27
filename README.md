# Kleiderschrank

Virtueller Kleiderschrank für iOS und Android. Kleidungsstücke fotografieren, automatisch erkennen und freistellen lassen, im einheitlichen Shop-Layout durchstöbern, am Mannequin kombinieren und passende Outfits für jeden Anlass vorschlagen lassen.

Stand: Prototyp. Eine Codebasis für beide Plattformen (Expo SDK 58, React Native, TypeScript, Expo Router).

## Was der Prototyp kann

| Bereich | Funktion |
| --- | --- |
| **Schrank** | Foto aufnehmen oder mehrere aus der Galerie wählen. Die App stellt das Teil frei, erkennt Kategorie, Art, Farben, Muster, Passform, Material, Jahreszeit, Anlässe und (bei sichtbarem Logo) die Marke. Anzeige als einheitliche Produktkacheln mit Reitern je Kategorie, Suche, Filter und Sortierung. Kaufpreis optional. |
| **Heute** | Anlass wählen und bis zu sechs Outfit-Vorschläge aus dem eigenen Schrank erhalten, zusammengestellt nach Farbharmonie, Anlass, Jahreszeit und persönlichem Geschmack. Bewerten mit Daumen hoch oder runter, „Heute getragen“ protokollieren. |
| **Studio** | Outfits am Mannequin zusammenstellen: Teile antippen oder hineinziehen, per seitlichem Wischen durch eine Kategorie blättern, Position und Größe anpassen. Eigenes Ganzkörperfoto als Mannequin möglich. |
| **Tagebuch** | Kalender mit getragenen Outfits, Statistiken (meistgetragen, lange nicht getragen, Kosten pro Tragen), gespeicherte Outfits. |
| **Profil** | KI-Zugang, Stilprofil, Demo-Kleiderschrank laden oder entfernen. |

## Testen auf dem Android-Handy

### Variante A: fertige APK (am einfachsten)

1. Auf dem Handy im Browser bei GitHub anmelden und im Repository **Releases → „Prototyp (aktuell)“** öffnen.
2. `kleiderschrank-prototyp.apk` herunterladen und installieren (Android fragt einmalig nach der Erlaubnis für „Unbekannte Apps“).
3. App öffnen, unter **Profil → KI-Zugang** den Anthropic-API-Schlüssel einfügen und speichern.
4. Im Schrank **„Demo-Kleiderschrank laden“** antippen, um sofort alles ausprobieren zu können, oder eigene Teile fotografieren.

Die APK wird bei jedem Push auf `main` automatisch von GitHub Actions neu gebaut.

### Variante B: Expo Go (für die Entwicklung)

Voraussetzung: Node.js 20 oder neuer auf dem Rechner, Expo Go aus dem Play Store auf dem Handy, beide im selben WLAN.

```bash
git clone https://github.com/L0Landi2k/kleiderschrank-app.git
cd kleiderschrank-app
npm install
npx expo start          # QR-Code mit Expo Go scannen
npx expo start --tunnel # falls Handy und Rechner nicht im selben Netz sind
```

## KI-Zugang und Schlüssel

Der Anthropic-Schlüssel steht weder im Repository noch im App-Paket.

- **Prototyp:** Der Schlüssel wird einmal in der App eingegeben und im Keystore des Geräts gespeichert.
- **Produktion:** Die App spricht mit einem eigenen Proxy (`server/worker.js`, Cloudflare Worker). Der Schlüssel liegt nur dort. Aktivierung über `EXPO_PUBLIC_AI_PROXY_URL`, siehe `.env.example`.

## Wie die Bildverarbeitung funktioniert

1. Das Foto wird auf maximal 1280 px verkleinert.
2. Parallel laufen
   - die **Erkennung** mit Claude (strukturierte Ausgabe nach festem Schema, `src/services/ai`), und
   - das **Freistellen** direkt auf dem Gerät: Segmentierungsmodell U²-Net-p (Apache-2.0) über onnxruntime-web (MIT) in einer unsichtbaren WebView (`src/services/background`, Quelltext in `tools/bgworker`). Das Foto verlässt dafür das Gerät nicht.
3. Ergebnis ist ein eng beschnittenes, transparentes PNG. Die einheitliche Darstellung (gleiches Seitenverhältnis, gleicher Rand, heller Grund) übernimmt die Produktkachel.

## Outfit-Vorschläge

Die Engine (`src/domain/outfitEngine.ts`) ist reine, getestete Logik ohne Serverabhängigkeit. Sie bewertet Kombinationen nach Farbharmonie (neutrale Farben, klassische Paare, Ton in Ton, höchstens zwei Akzentfarben, Musterregel), Formalität und Anlass, Jahreszeit, Abwechslung und dem gelernten Stilprofil aus Bewertungen und Trage-Log. Die Farbregeln stehen als lesbare Tabelle am Anfang der Datei und lassen sich dort anpassen.

## Projektstruktur

```
src/app/         Routen (Expo Router): Tabs Schrank, Heute, Studio, Tagebuch, Profil; Hinzufügen; Detail
src/components/  UI-Bausteine
src/domain/      Datenmodell, Stammdaten, Farblogik, Outfit-Engine (mit Tests)
src/services/    KI, Freistellen, Speicher, Foto-Pipeline, Demo-Daten
src/store/       Zustand (persistiert auf dem Gerät)
src/theme/       Design-Tokens
server/          KI-Proxy für die Produktion
tools/bgworker/  Quelltext des Freisteller-Workers
```

## Entwicklung

```bash
npx tsc --noEmit        # Typprüfung
npx jest                # Unit-Tests
npx expo start --web    # Vorschau im Browser
npm run build:bgworker  # Freisteller-Worker neu bauen
```

## Weg in die Stores

Die App ist von Beginn an für beide Stores angelegt: gemeinsame Codebasis, Safe-Areas, Bundle-IDs (`app.kleiderschrank.mobile`), Berechtigungstexte und `eas.json` mit Profilen für Entwicklung, Vorschau und Produktion.

Offen bis zur Veröffentlichung:

- Nutzerkonten und Cloud-Synchronisation (z. B. Supabase), damit der Schrank ein Gerätewechsel übersteht.
- KI-Proxy mit Anmeldung und Kontingenten in Betrieb nehmen.
- Signierte Store-Builds über EAS (`eas build --profile production`), Apple-Entwicklerkonto und Play-Console-Konto.
- Datenschutzerklärung, Store-Texte und Screenshots.

## Lizenzen der Beispieldaten

Die Fotos des Demo-Kleiderschranks stammen aus dem Datensatz [clothing-dataset-small](https://github.com/alexeygrigorev/clothing-dataset-small) (CC0).
