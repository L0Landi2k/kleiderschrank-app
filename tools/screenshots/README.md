# Store-Screenshots

Erzeugt die Store-Screenshots (Deutsch) aus der echten App: Web-Build, Demo-Schrank mit Trage-Historie,
danach Überschrift + Handyrahmen.

```bash
npx expo export -p web
node tools/screenshots/serve.js dist 8090 &      # statischer Server mit SPA-Fallback
node tools/screenshots/capture.js                 # App-Ansichten → tools/screenshots/raw/ (1290×2796)
node tools/screenshots/compose.js                 # fertige Bilder → tools/screenshots/out/{ios-6.9,play}/
cp tools/screenshots/out/play/*.png fastlane/metadata/android/de-DE/images/phoneScreenshots/
cp tools/screenshots/out/ios-6.9/*.png store/screenshots/ios-6.9/de-DE/
```

- `seed.js` setzt Trage-Log (Nov/Dez 2026), Marken, Favoriten und blendet Hinweiskarten aus (`capture.js`).
  Die Uhr im Browser steht auf Sa., 12.12.2026, 8:40.
- Studio: Das Demo-Modell hat keine angepassten Ebenen; `capture.js` legt das echte Anprobe-Ergebnis
  `studio-tryon.png` (Bomberjacke, weißes Shirt, Skinny Jeans, Sneaker aus dem Demo-Schrank) über die Fläche.
- Überschriften und Untertitel stehen in `compose.js` (`SLIDES`).
- Demo-Fotos (`assets/demo/`) sind Shop-Fotos aus dem App-Prompt (`src/services/studio/prompt.ts`, Modell
  `gemini-3.1-flash-image`), Hintergrund per Flutfüllung entfernt, auf 640 px verkleinert, 256 Farben.
