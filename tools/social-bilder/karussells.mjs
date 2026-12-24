// Karussells für Instagram und TikTok-Fotomodus (1080 × 1350).
// art: 'foto' (Vollbild mit Text unten), 'look' (Outfit am Model), 'teile' (Produktbilder), 'liste' (Text)
export const karussells = {
  'strick-3-outfits': [
    { art: 'teile', marke: 'Outfit-Idee', titel: 'Ein Grobstrick, drei Outfits', text: 'Alles aus dem eigenen Schrank.', teile: ['w11'] },
    { art: 'look', marke: '1 · Alltag', titel: 'Mit gerader Jeans', text: 'Helles Blau lässt Creme weich wirken.', bild: 'look3' },
    { art: 'look', marke: '2 · Abendessen', titel: 'Mit Satinrock', text: 'Grob trifft glatt. Der Kontrast macht es schick.', bild: 'look4' },
    { art: 'look', marke: '3 · Draußen', titel: 'Mit Wollmantel', text: 'Camel und Creme: Ton in Ton, aber warm.', bild: 'look6' },
    { art: 'liste', marke: 'Zum Merken', titel: 'So findest du mehr Outfits pro Teil', punkte: ['Wechsle nur ein Teil, nicht alles', 'Mische grobe und glatte Stoffe', 'Bleib bei zwei bis drei Farben', 'Tausche zuletzt die Schuhe'], text: 'Speichern und morgen früh ausprobieren.' },
  ],
  silvester: [
    { art: 'foto', hellerGrund: true, marke: 'Silvester', titel: 'Das Outfit für die ganze Nacht', text: 'Drinnen warm, draußen Frost, dazwischen tanzen.', bild: 'titel', lage: '45% 50%' },
    { art: 'foto', hellerGrund: true, marke: 'Die Glanz-Regel', titel: 'Ein Teil glänzt, der Rest bleibt matt', text: 'So wirkt Glitzer modern statt verkleidet.', bild: 'glanz-regel', lage: '50% 20%' },
    { art: 'foto', hellerGrund: true, marke: 'Party bei Freunden', titel: 'Glitzerrock und schwarzer Strick', text: 'Dazu Blockabsatz. Der hält auch beim Tanzen.', bild: 'titel', lage: '62% 50%', zoom: 1.25 },
    { art: 'foto', hellerGrund: true, marke: 'Dinner', titel: 'Satinbluse und schwarze Hose', text: 'Am Tisch sieht man vor allem den Oberkörper.', bild: 'glanz-regel', lage: '50% 0%', zoom: 1.5 },
    { art: 'foto', marke: 'Mitternacht', titel: 'Wollmantel drüber', text: 'Kunststofffasern können leicht Feuer fangen. Halte Abstand zum Feuerwerk.', bild: 'draussen', lage: '50% 40%' },
    { art: 'liste', marke: 'Checkliste', titel: 'Bevor du losgehst', punkte: ['Schuhe sind eingelaufen', 'Flaches Paar zum Wechseln dabei', 'Zweite Strumpfhose für draußen', 'Kleine Tasche, Hände frei'], text: 'Fünf komplette Outfits findest du im Blog auf tuckly.de' },
  ],
  ausmisten: [
    { art: 'teile', marke: 'Neues Jahr', titel: 'Ausmisten ohne Reue: 5 Fragen', text: 'Pro Teil reicht eine halbe Minute.', teile: ['w3', 'w5', 'w9'] },
    { art: 'teile', marke: 'Frage 1', titel: 'Habe ich es im letzten Jahr getragen?', text: 'Wenn nein: Was hat gefehlt? Der Anlass oder die Lust?', teile: ['w5'] },
    { art: 'teile', marke: 'Frage 2', titel: 'Passt es mir heute?', text: 'Nicht irgendwann. Heute.', teile: ['w2'] },
    { art: 'teile', marke: 'Frage 3', titel: 'Habe ich das schon einmal?', text: 'Behalte das Teil, das du zuerst greifst.', teile: ['w8', 'w12'] },
    { art: 'teile', marke: 'Frage 4', titel: 'Passt es zu drei anderen Teilen?', text: 'Dann bleibt es. Sonst hängt es nur.', teile: ['w4', 'w11', 'w1'] },
    { art: 'teile', marke: 'Frage 5', titel: 'Unsicher?', text: 'Ab in eine Kiste mit Datum. Fehlt es dir 30 Tage nicht, darf es gehen.', teile: ['w10'] },
    { art: 'liste', marke: 'Und dann?', titel: 'Wohin mit den Teilen', punkte: ['Gut erhalten: verkaufen oder tauschen', 'Tragbar: spenden, vorher nachfragen', 'Kleiner Schaden: reparieren', 'Kaputt: Altkleider nach örtlichen Regeln'], text: 'Speichern fürs nächste freie Wochenende.' },
  ],
};
