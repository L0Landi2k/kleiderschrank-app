# Kleiderschrank – Hinweise für Entwickler und KI-Agenten

Virtueller Kleiderschrank für iOS und Android (Expo SDK 58, React Native 0.88, TypeScript, Expo Router).
UI-Sprache ist Deutsch. Code-Bezeichner Englisch, Kommentare Deutsch.

## Expo hat sich geändert – nicht aus dem Gedächtnis arbeiten

APIs von Expo, Reanimated (v4), Gesture Handler (v3) und Expo Router ändern sich mit jeder Version.
Vor der Nutzung einer API die Typdefinitionen/README in `node_modules/<paket>` lesen.

## Befehle

```bash
npx tsc --noEmit        # Typprüfung – muss fehlerfrei sein
npx jest                # Unit-Tests (Domänenlogik)
npx expo start          # Dev-Server (Expo Go)
npx expo export -p web  # Web-Build (für schnelle Sichtprüfung)
npm run build:bgworker  # Freisteller-Worker neu bauen (nach Änderungen in tools/bgworker)
```

## Architektur

- `src/domain/` – reine Logik ohne React/Expo: Typen (`types.ts`), Stammdaten und deutsche Labels (`catalog.ts`),
  Farblogik (`color.ts`), Outfit-Engine (`outfitEngine.ts`). Hier gehören Unit-Tests hin.
- `src/store/` – Zustand-Stores: `wardrobe.ts` (Teile, Outfits, Trage-Log, Stilprofil; persistiert), `settings.ts` (KI-Zugang).
- `src/services/` – Seiteneffekte: `ai/` (Claude-Aufrufe), `background/` (Freistellen per WebView-Worker),
  `storage/` (Dateien, Key-Value, Keystore), `garmentPipeline.ts` (Foto → Entwurf → Teil).
- `src/components/` – wiederverwendbare UI (`ui.tsx`, `ProductCard.tsx`, `GarmentImage.tsx`).
- `src/theme/` – Design-Tokens. Keine festen Farben/Abstände in Screens, immer Tokens.
- `src/app/` – nur Routen (Expo Router). Logik gehört nicht in Routen-Dateien.

## Regeln

- **Beide Plattformen von Anfang an:** keine plattformspezifischen Annahmen, Safe-Areas beachten (`Screen` aus `ui.tsx`),
  Touch-Ziele ≥ 44 pt, keine festen Bildschirmgrößen. Plattformunterschiede über `.web.ts`/`.native.ts`-Dateien oder `Platform.select`.
- **Expo-Go-kompatibel bleiben:** nur Bibliotheken, die in Expo Go enthalten sind. Neue native Module nur nach Absprache.
- **Geheimnisse:** API-Schlüssel niemals einchecken oder ins Bundle legen. Zugang läuft über `src/store/settings.ts`
  (Keystore) oder den Proxy in `/server`.
- **Web muss lauffähig bleiben** (dient als Testplattform): keine nur-nativen Aufrufe ohne `.web`-Variante.
- Bilder von Kleidungsstücken sind transparente, eng beschnittene PNGs; Darstellung immer über `GarmentImage`.
- Interaktive Elemente bekommen `testID` und `accessibilityLabel`.
- Der React Compiler ist aktiv: keine manuellen `useMemo`/`useCallback` nötig, Komponenten rein halten.
