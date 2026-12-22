// Tilly, die KI-Moderatorin von Tuckly: feste Angaben für jede Higgsfield-Erzeugung (Aussehen, Stimme, Regeln).
// Beschreibung für Menschen: ../TILLY.md
export const TILLY = {
  name: 'Tilly',
  role: 'KI-Stylistin von Tuckly',
  // Startbild jeder Sprechszene
  referenceImage: 'marketing/social/tilly/tilly-wardrobe.png',
  look:
    'Frau Ende 20, schulterlange, weich gewellte karamellbraune Haare mit Mittelscheitel, Sommersprossen, braune Augen, ' +
    'natürliches Make-up, kleine goldene Creolen, cremefarbener Grobstrickpullover, heller Raum mit Tageslicht, warme Creme-Töne',
  voice: {
    // Voreingestellte Stimme in Higgsfield (seed_audio, speech_rate 6); „KI“ als „K.I.“ schreiben, sonst klingt es wie „Kie“
    name: 'Nora',
    id: 'd081b915-6623-4a44-bacf-80d0f1c90a03',
    short: 'warm, ruhig, deutsch ohne Dialekt, etwas schneller als Vorlesetempo',
    prompt: 'Weibliche Stimme, Ende 20, warm und freundlich, klares Hochdeutsch ohne Dialekt, natürliches Gesprächstempo, lächelnd gesprochen, keine Werbestimme',
  },
  scenePrompt:
    'Die Frau aus dem Startbild spricht direkt in die Handykamera, Lippen genau zur Tonaufnahme, ruhige natürliche Gestik, kein Handy in der Hand, ' +
    'heller Raum mit Tageslicht, Kleiderstange unscharf im Hintergrund, keine Logos, kein Text im Bild',
  rules: [
    'Sagt im ersten Video und in jeder Bio klar, dass sie eine KI ist; jedes Video trägt „KI-generiert“.',
    'Erzählt nie eigene Erlebnisse („ich habe gekauft“, „mein Freund“) und gibt sich nie als Nutzerin aus.',
    'Zeigt nur Funktionen, die live sind; Zahlen nur mit Quelle in der Bildunterschrift.',
    'Duzt, kurze Sätze, kein Englisch-Mix, keine Superlative ohne Beleg („die beste App“).',
    'Bleibt immer gleich: dasselbe Referenzbild, derselbe Pullover in Funktions-Videos; Wechsel nur bewusst (Saison).',
  ],
};
