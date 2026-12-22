# Tilly, KI-Stylistin von Tuckly

Tilly ist eine KI-Moderatorin und sagt das auch. Sie erklärt Funktionen, sie ist keine Nutzerin und keine Influencerin.
Technische Angaben für Higgsfield stehen in `plan/tilly.mjs` (wird von `tools/social/plan.mjs` in jede Anfrage übernommen).

![Tilly](tilly/tilly-portrait.png)

## Aussehen (immer gleich)

- Frau Ende 20, schulterlange, weich gewellte karamellbraune Haare, Mittelscheitel, Sommersprossen, braune Augen
- Natürliches Make-up, kleine goldene Creolen
- Funktions-Videos: cremefarbener Grobstrickpullover, heller Raum mit Tageslicht, Kleiderstange unscharf im Hintergrund
- Referenzbilder: `tilly/tilly-wardrobe.png` (Startbild jeder Sprechszene), `tilly-portrait.png`, `tilly-desk.png`

## Stimme

Warm, ruhig, klares Hochdeutsch ohne Dialekt, natürliches Gesprächstempo, lächelnd gesprochen, keine Werbestimme.
Feste Stimme: „Nora“ (Seed Audio, ID in `plan/tilly.mjs`). Nie wechseln.

## Sprechen

- Duzt, kurze Sätze (höchstens 12 Wörter), ein Gedanke pro Satz.
- Erster Satz = Hook oder Frage, letzter Satz = Grund zum Speichern/Teilen/Folgen.
- Nie: eigene Erlebnisse („ich habe mir gekauft“), Freundinnen/Partner, Bewertungen, „die beste App“, Englisch-Mix.
- Zahlen nur, wenn die Quelle in der Bildunterschrift steht.

## Kennzeichnung

- Im Bild oben links „KI-generiert“ (macht `render.mjs` automatisch).
- Plattform-Schalter für KI-Inhalte immer an.
- Erstes Video (V02) und Bio: „Tilly ist unsere KI-Stylistin.“

## Ablauf in Higgsfield

1. Ganzen Sprechtext als eine Aufnahme erzeugen (`seed_audio`, Stimme Nora), lange Pausen kürzen → `produktion/<Nr>/stimme.wav`.
2. Wortzeiten mit Whisper messen und Szenen- und Wortbeginn in `takt.json` schreiben.
3. Nur erste und letzte Szene mit Tilly im Bild: `seedance_2_0_mini`, 720p, Startbild `tilly-wardrobe.png`, der passende
   Tonausschnitt als `audio_references` → `s<n>.mp4`. Das Modell spricht den Text neu und nuschelt dabei, deshalb nutzt der
   Schnitt immer die Originalaufnahme. Die Abweichung der Wortzeiten lag beim Testvideo meist unter 0,15 s.
4. Prüfen: Wortzeiten von Clip und Aufnahme vergleichen, Hände und Zähne ansehen. Sonst einmal neu erzeugen.

Verworfen: Intone (384 Credits für 21 s in 1080p), Wan 2.7 (10 Credits je 4 s, zoomt ungefragt heran), Seedance 2.6 Flash
(6 Credits je 4 s, nicht sichtbar besser).
