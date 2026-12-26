# Tilly, KI-Stylistin von Tuckly

Tilly ist eine KI-Moderatorin und sagt das auch. Sie erklärt Funktionen, sie ist keine Nutzerin und keine Influencerin.
Technische Angaben für Higgsfield stehen in `plan/tilly.mjs` (wird von `tools/social/plan.mjs` in jede Anfrage übernommen).

![Tilly](tilly/tilly-portrait.png)

## Aussehen (immer gleich)

- Frau Ende 20, schulterlange, weich gewellte karamellbraune Haare, Mittelscheitel, Sommersprossen, braune Augen
- Natürliches Make-up, kleine goldene Creolen
- Funktions-Videos: cremefarbener Grobstrickpullover, heller Raum mit Tageslicht, Kleiderstange unscharf im Hintergrund
- Referenzbilder: `tilly/tilly-portrait.png` (Hauptbild für HappyWan), `tilly-desk.png`, `tilly-wardrobe.png`
- In Higgsfield einmal als Charakter (Soul ID) anlegen und für jedes Bild/Video wiederverwenden.

## Stimme

Warm, ruhig, klares Hochdeutsch ohne Dialekt, natürliches Gesprächstempo, lächelnd gesprochen, keine Werbestimme.
Einmal festlegen (Stimm-ID in Higgsfield notieren) und nie wechseln.

## Sprechen

- Duzt, kurze Sätze (höchstens 12 Wörter), ein Gedanke pro Satz.
- Erster Satz = Hook oder Frage, letzter Satz = Grund zum Speichern/Teilen/Folgen.
- Nie: eigene Erlebnisse („ich habe mir gekauft“), Freundinnen/Partner, Bewertungen, „die beste App“, Englisch-Mix.
- Zahlen nur, wenn die Quelle in der Bildunterschrift steht.

## Kennzeichnung

- Im Bild oben links „KI-generiert“ (macht `render.mjs` automatisch).
- Plattform-Schalter für KI-Inhalte immer an.
- Erstes Video (V02) und Bio: „Tilly ist unsere KI-Stylistin.“

## Ablauf in Higgsfield (je Video ein Stück)

1. HappyWan (Talking Avatar), Bild `tilly/tilly-portrait.png`, Format 9:16.
2. Text = „Higgsfield HappyWan, ein Stück“ aus `plan/SKRIPTE.md` (ganzer Sprechtext am Stück).
3. Ergebnis speichern als `produktion/<Nr>/tilly.mp4`. Der Schnitt legt App-Aufnahmen über die passenden Sätze.
4. Prüfen: Lippen synchron, keine Verformungen an Händen/Zähnen, Stimme gleich. Sonst einmal neu erzeugen.
