# Tilly, unsere Stylistin

Tilly ist eine KI-Moderatorin. Das zeigt die Einblendung „KI-generiert“, im Text heißt sie einfach „Tilly, unsere Stylistin“. Sie erklärt Funktionen, sie ist keine Nutzerin und keine Influencerin.
Technische Angaben für Higgsfield stehen in `plan/tilly.mjs` (wird von `tools/social/plan.mjs` in jede Anfrage übernommen).

![Tilly](tilly/tilly-portrait.png)

## Aussehen (immer gleich)

- Frau Ende 20, schulterlange, weich gewellte karamellbraune Haare, Mittelscheitel, Sommersprossen, braune Augen
- Natürliches Make-up, kleine goldene Creolen
- Funktions-Videos: cremefarbener Grobstrickpullover, heller Raum mit Tageslicht, Kleiderstange unscharf im Hintergrund
- Referenzbilder: `tilly/tilly-wardrobe.png` (Startbild jeder Sprechszene), `tilly-portrait.png`, `tilly-desk.png`

## Stimme

Warm, ruhig, klares Hochdeutsch ohne Dialekt, natürliches Gesprächstempo, lächelnd gesprochen, keine Werbestimme.
Fest gewählt am 22.12.2026 (Andreas): „Stimme 9“, Seed Audio 1.5 mit der Referenzaufnahme `tilly/tilly-stimme.mp3`
(Higgsfield-Auftrag und Prompt in `plan/tilly.mjs`). Gilt für alle Videos, nie wechseln. Kosten etwa 2,5 Credits je Video.
„Nora“ aus dem ersten Testvideo ist abgelehnt (Akzent, Roboterklang).

## Outfits und Trageweise (immer gleich)

Bilder mit `nano_banana_3` über Higgsfield: 1K für Bilder in der App-Ansicht, 2K für bildfüllende Szenen.
Ohne Vorgabe steckt das Modell Pullover mal rein und mal nicht. Deshalb steht in **jedem** Bildauftrag die passende Regel:

- **Strick und Sweatshirts:** immer drüber, auch unter Mantel oder Jacke.
  `Styling rule: the sweater is worn fully untucked, its ribbed hem hangs straight and visible all the way around over the bottoms, covering the waistband; not tucked in, not half tucked, not bloused.`
- **T-Shirt, Bluse, Hemd unter dem Blazer oder zur Stoffhose:** immer ganz reingesteckt.
  `Styling rule: the top is fully tucked into the waistband all the way around, the waistband is visible; not half tucked.`
- Dasselbe Teil wird in allen Videos gleich getragen. Vor dem Schnitt alle Looks nebeneinander ansehen, Abweichungen neu erzeugen.

Test am 22.12.2026: mit der Regel 8 von 8 Bildern richtig (4× 1K, 4× 2K).

## Sprechen

- Duzt, kurze Sätze (höchstens 12 Wörter), ein Gedanke pro Satz.
- Erster Satz = Hook oder Frage, letzter Satz = Grund zum Speichern/Teilen/Folgen.
- Nie: eigene Erlebnisse („ich habe mir gekauft“), Freundinnen/Partner, Bewertungen, „die beste App“, Englisch-Mix.
- Zahlen nur, wenn die Quelle in der Bildunterschrift steht.

## Kennzeichnung

- „KI-generiert“ durchgehend im Bild, aber dezent (Andreas, 24.12.2026): oben links, 26 px bei 1080 px Breite, auf Foto weiß mit 65 % Deckkraft
  und weichem Schatten, auf Creme grau mit 75 % (macht `render.mjs` automatisch). Nicht kleiner oder blasser, nie weglassen: Art. 50 KI-VO verlangt
  „klar und unterscheidbar, spätestens beim ersten Kontakt“, nennt aber keine Größe. Dass Plattform-Schalter oder Beschreibung allein reichen, ist nicht belegt.
- Plattform-Schalter für KI-Inhalte immer an.
- Sprechtext, Bildunterschrift und Bio: „Tilly, unsere Stylistin“, ohne „KI“ davor (Andreas, 22.12.2026).
- Tilly gibt sich nie als echter Mensch aus. Fragt jemand in den Kommentaren, ob sie echt ist: ehrlich antworten, dass sie KI-generiert ist.

## Ablauf in Higgsfield

1. Ganzen Sprechtext als eine Aufnahme erzeugen (mit der festen Stimme), lange Pausen kürzen → `produktion/<Nr>/stimme.wav`.
2. Wortzeiten mit Whisper messen und Szenen- und Wortbeginn in `takt.json` schreiben.
3. Nur erste und letzte Szene mit Tilly im Bild: `seedance_2_0_mini`, 720p, Startbild `tilly-wardrobe.png`, der passende
   Tonausschnitt als `audio_references` → `s<n>.mp4`. Das Modell spricht den Text neu und nuschelt dabei, deshalb nutzt der
   Schnitt immer die Originalaufnahme. Die Abweichung der Wortzeiten lag beim Testvideo meist unter 0,15 s.
   Der Ausschnitt muss die 4 s mit Sprache füllen (Nachbarsatz mitnehmen, danach schneiden), sonst dehnt das Modell den Satz und
   die Lippen laufen nach. Im Prompt „hands are empty, no phone“, sonst übernimmt es das Handy aus dem Startbild.
4. Prüfen: Wortzeiten von Clip und Aufnahme vergleichen, Hände und Zähne ansehen. Sonst einmal neu erzeugen.

Verworfen: Intone (384 Credits für 21 s in 1080p), Wan 2.7 (10 Credits je 4 s, zoomt ungefragt heran), Seedance 2.6 Flash
(6 Credits je 4 s, nicht sichtbar besser).
