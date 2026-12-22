// Contentplan Januar/Februar 2027: 40 Videos + 12 Karussells (Quelle der Wahrheit).
// Aus dieser Datei entstehen SKRIPTE.md (node tools/social/plan-md.mjs) und die Schnittaufträge (tools/social/render.mjs).
//
// Regeln (siehe ../MANAGER.md): nur Funktionen, die live in der App sind; Tilly ist über die Einblendung „KI-generiert“ als KI erkennbar und behauptet
// keine eigenen Erlebnisse; jede Zahl mit Quelle in der Bildunterschrift; Text im Bild auch ohne Ton verständlich.
//
// Szenen-Quellen (src):
//   app      = echte Bildschirmaufnahme aus der Tuckly-Web-Version (tools/social/record.mjs, Name in `rec`)
//   tilly    = KI-Moderatorin Tilly spricht in die Kamera (Higgsfield HappyWan, Sprechtext = `say`)
//   broll    = kurzer KI-Clip ohne Sprache (Higgsfield Seedance/Kling, Prompt = `prompt`)
//   still    = Standbild (App-Bild oder Nano-Banana-Bild, Prompt = `prompt`), leicht gezoomt
//   card     = Textkarte im Tuckly-Stil (nur `text`)
// `text` = Text im Bild für diese Szene, `say` = gesprochener Text (wird auch Untertitel).
// `hooks` = drei Varianten der ersten Szene (Text im Bild; bei Tilly-Videos auch gesprochen). Variante A ist Standard,
// B und C laufen auf Instagram als Probe-Reels; die beste wird danach überall genutzt.

export const START = '2027-01-04'; // Montag der Woche 1 (verschiebt sich, bis Tuckly öffentlich im Store ist)

const TAGS = {
  anprobe: ['#tuckly', '#outfitideen', '#virtuelleanprobe', '#kleiderschrankapp', '#onlineshopping'],
  schrank: ['#tuckly', '#kleiderschrankapp', '#outfitideen', '#clueless', '#capsulewardrobe'],
  koffer: ['#tuckly', '#kofferpacken', '#packliste', '#reisetipps', '#handgepaeck'],
  zahlen: ['#tuckly', '#ausmisten', '#kleiderschrank', '#nachhaltigemode', '#capsulewardrobe'],
  funktion: ['#tuckly', '#kleiderschrankapp', '#outfitplaner', '#appempfehlung', '#outfitideen'],
};

export const videos = [
  // ───────────── Woche 1: Ausmisten, Vorsätze, Winter ─────────────
  {
    id: 'V01', week: 1, day: 'Mo', pillar: 'anprobe', format: 'app', length: 14,
    title: 'Kleid anprobiert, ohne es zu kaufen',
    hooks: ['Dieses Kleid ist nicht gekauft. Nur anprobiert.', 'Erst anprobieren, dann kaufen. Vom Sofa aus.', 'Rücksendung gespart in 10 Sekunden'],
    scenes: [
      { src: 'app', rec: 'ad-shop-page', say: 'Kleid im Shop gesehen, aber du bist nicht sicher?', text: 'Screenshot aus dem Shop' },
      { src: 'app', rec: 'ad-shop-result', say: 'Mach einen Screenshot, und Tuckly zieht es deinem Modell an.', text: 'Tuckly zieht es an' },
      { src: 'app', rec: 'ad-shop-verdict', say: 'Dazu siehst du, was aus deinem Schrank dazu passt.', text: 'Passt es zu deinem Schrank?' },
      { src: 'card', images: ['look7'], say: 'Erst anprobieren, dann kaufen.', text: 'Bald für iPhone & Android' },
    ],
    caption: 'Screenshot rein, anprobiert, entschieden. Tuckly zieht dir Teile aus Online-Shops virtuell an und zeigt, was du schon dazu hast. Schick das der Freundin, die alles zurückschickt.',
    tags: TAGS.anprobe, search: ['virtuelle Anprobe App', 'Kleider anprobieren online'],
  },
  {
    id: 'V02', week: 1, day: 'Di', pillar: 'funktion', format: 'tilly', length: 28,
    title: 'Tilly stellt sich vor: Was Tuckly kann',
    hooks: ['Dein Kleiderschrank passt jetzt in deine Hosentasche.', 'Hi, ich bin Tilly. Und ich bringe Ordnung in deinen Kleiderschrank.', '3 Dinge, die dein Kleiderschrank nicht kann. Tuckly schon.'],
    scenes: [
      { src: 'tilly', say: 'Hi, ich bin Tilly, die Stylistin von Tuckly.', text: 'Tilly, unsere Stylistin' },
      { src: 'still', prompt: 'Handyfoto von oben: bordeauxroter Strickpullover leicht zerknittert auf dem ungemachten Bett', say: 'Du fotografierst deine Teile,', text: 'Foto rein' },
      { src: 'app', rec: 'ad-wardrobe', say: 'Tuckly macht daraus saubere Produktbilder.', text: 'Produktbild raus' },
      { src: 'app', rec: 'ad-today', say: 'Jeden Morgen bekommst du ein Outfit, passend zum Wetter.', text: 'Outfit nach Wetter' },
      { src: 'app', rec: 'ad-studio', speed: 1.45, say: 'Und im Studio probierst du Kombis an einem Modell durch.', text: 'Kombis durchprobieren' },
      { src: 'tilly', say: 'Folge uns, ich zeig dir jede Funktion einzeln.', text: 'Folgen für Teil 2' },
    ],
    caption: 'Tilly ist unsere Stylistin und erklärt dir jede Tuckly-Funktion. Heute: der Überblick. Welche Funktion soll sie als Nächstes zeigen?',
    tags: TAGS.funktion, search: ['Kleiderschrank App', 'Outfit Planer App'],
  },
  {
    id: 'V03', week: 1, day: 'Mi', pillar: 'schrank', format: 'app', length: 18,
    title: 'Chers Schrank aus Clueless, in echt',
    hooks: ['Chers Kleiderschrank aus Clueless gibt es jetzt wirklich.', 'Wer wollte als Kind auch den Schrank von Cher?', '1995 war das Science-Fiction. Heute ist es eine App.'],
    scenes: [
      { src: 'broll', prompt: 'Begehbarer Kleiderschrank im 90er-Stil, Kamerafahrt auf ein leuchtendes Display, warme Farben, keine Personen, keine Logos', say: 'Erinnerst du dich an den Kleiderschrank aus Clueless?', text: 'Erinnerst du dich?' },
      { src: 'app', rec: 'ad-wardrobe', say: 'Den gibt es jetzt wirklich, mit deinen eigenen Sachen.', text: 'Dein Schrank als Katalog' },
      { src: 'app', rec: 'ad-studio', speed: 1.4, say: 'Oberteil wischen, Hose wischen, und an einem Modell ansehen.', text: 'Wischen und kombinieren' },
      { src: 'card', images: ['look2', 'look4', 'look5'], say: 'Wer hätte ihn damals auch gewollt?', text: 'Warteliste: Link im Profil' },
    ],
    caption: 'Der Clueless-Schrank, nur mit deinen eigenen Sachen. Durchwischen, kombinieren, an einem Modell ansehen. Wer hätte ihn damals auch gewollt?',
    tags: TAGS.schrank, search: ['Clueless Kleiderschrank App', 'digitaler Kleiderschrank'],
  },
  {
    id: 'V04', week: 1, day: 'Do', pillar: 'anprobe', format: 'app', length: 12,
    title: 'Drei Jacken, eine Entscheidung',
    hooks: ['Drei Jacken anprobiert, keine bestellt.', 'Stop. Nicht alle drei bestellen.', 'A, B oder C? Kommentier.'],
    scenes: [
      { src: 'app', rec: 'ad-shop-a', say: 'Drei Jacken, eine Entscheidung. A, die schwarze Lederjacke.', text: 'A: Lederjacke' },
      { src: 'app', rec: 'ad-shop-b', say: 'B, die olivgrüne Steppjacke.', text: 'B: Steppjacke' },
      { src: 'app', rec: 'ad-shop-c', say: 'Oder C, die cremefarbene Bouclé-Jacke.', text: 'C: Bouclé-Jacke' },
      { src: 'card', images: ['look8', 'look9', 'look10'], say: 'Welche würdest du nehmen?', text: 'A, B oder C?' },
    ],
    caption: 'Drei Jacken aus dem Shop, virtuell anprobiert mit Tuckly. Welche nimmst du? Antwort in die Kommentare.',
    tags: TAGS.anprobe, search: ['Jacke anprobieren App', 'virtuelle Anprobe'],
  },
  {
    id: 'V05', week: 1, day: 'Fr', pillar: 'zahlen', format: 'tilly', length: 22,
    title: '107 Teile im Schrank',
    hooks: ['107 Teile im Schrank. Wie viele trägst du?', 'Rate mal, wie viele Teile in deinem Schrank hängen.', 'Ausmisten im Januar? Erst zählen.'],
    scenes: [
      { src: 'still', prompt: 'Handyfoto: übervoller offener Kleiderschrank im hellen Schlafzimmer, dicht behängte Stange, hohe Pulloverstapel, keine Personen', say: 'Frauen in Deutschland haben im Schnitt 107 Kleidungsstücke im Schrank.', text: '107 Teile (Greenpeace 2022)' },
      { src: 'app', rec: 'ad-wardrobe', say: 'Die Frage ist nicht, wie viele, sondern welche du wirklich trägst.', text: 'Welche trägst du wirklich?' },
      { src: 'app', rec: 'ad-stats', say: 'Tuckly zählt mit, was du trägst,', text: 'Dein Schrank in Zahlen' },
      { src: 'app', rec: 'ad-shelf', say: 'und zeigt dir deine Ladenhüter.', text: 'Deine Ladenhüter' },
      { src: 'tilly', say: 'Speicher dir das für dein Ausmisten.', text: 'Speichern fürs Ausmisten' },
    ],
    caption: '107 Teile im Schnitt (Greenpeace-Umfrage 2022). Tuckly zeigt dir, welche du wirklich trägst und welche nur hängen. Wie viele schätzt du bei dir?',
    tags: TAGS.zahlen, search: ['Kleiderschrank ausmisten', 'wie viele Kleidungsstücke'],
  },
  {
    id: 'V06', week: 1, day: 'Sa', pillar: 'zahlen', format: 'app', length: 15,
    title: 'Mein Monatsrückblick',
    hooks: ['Dein Dezember im Kleiderschrank.', 'Was du im Dezember wirklich getragen hast.', 'Dein Kleiderschrank hat einen Jahresrückblick.'],
    scenes: [
      { src: 'app', rec: 'ad-recap', say: 'Was hast du im Dezember wirklich getragen? Tuckly zeigt dir jeden Monat deinen Rückblick.', text: 'Dein Monat in Outfits' },
      { src: 'app', rec: 'ad-recap-top', say: 'Dein Lieblingsteil, deine Farben, deine Outfits.', text: 'Lieblingsteil und Farben' },
      { src: 'card', images: ['w8', 'w2', 'w3'], cutout: true, say: 'Alles aus deinem Trage-Tagebuch. Was wäre dein Top-Teil?', text: 'Dein Trage-Tagebuch' },
    ],
    caption: 'Monatsrückblick für den Kleiderschrank: Tuckly zeigt jeden Monat, was du getragen hast, deine Lieblingsteile und Farben. Was wäre dein Top-Teil?',
    tags: TAGS.zahlen, search: ['Outfit Tagebuch App', 'Kleiderschrank Rückblick'],
  },

  // ───────────── Woche 2: Jahresanfang, sechs verschiedene Funktionen ─────────────
  {
    id: 'V31', week: 2, day: 'Di', pillar: 'funktion', format: 'app', length: 15,
    title: 'Stil-Chat: Outfit fürs Date',
    hooks: ['Was ziehe ich zum Date an? Frag deinen Schrank.', 'Eine Stylistin, die deinen Kleiderschrank kennt.', 'Du hast ein Date und keine Idee?'],
    scenes: [
      { src: 'app', rec: 'ad-chat-ask', say: 'Du hast ein Date und keine Idee? Frag einfach im Stil-Chat. Du schreibst, was du vorhast,', text: 'Frag einfach' },
      { src: 'app', rec: 'ad-chat', say: 'und bekommst Outfits aus deinen eigenen Teilen, mit Begründung.', text: 'Antwort aus deinem Schrank' },
      { src: 'card', images: ['look4', 'look5'], say: 'Was würdest du als Erstes fragen?', text: 'Deine erste Frage?' },
    ],
    caption: 'Im Stil-Chat fragst du, was du anziehen sollst, und bekommst Outfits aus deinem eigenen Schrank. Was würdest du als Erstes fragen? Tuckly startet bald: Warteliste über den Link im Profil.',
    tags: TAGS.funktion, search: ['KI Stylist', 'Outfit Hilfe App'],
  },
  {
    id: 'V08', week: 2, day: 'Mo', pillar: 'funktion', format: 'tilly', length: 16,
    title: 'Outfit nach dem Wetter von morgen',
    hooks: ['Morgen 2 Grad und Regen. Dein Outfit steht schon.', 'Nie wieder morgens vor dem Schrank stehen.', 'Was zieh ich morgen an? Frag Tuckly.'],
    scenes: [
      { src: 'tilly', say: 'Morgen zwei Grad und Regen? Dein Outfit steht schon heute Abend.', text: 'Tilly, unsere Stylistin' },
      { src: 'app', rec: 'ad-tomorrow', say: 'Ab siebzehn Uhr zeigt dir Tuckly, was morgen zum Wetter passt.', text: 'Ab 17 Uhr: dein Morgen' },
      { src: 'app', rec: 'ad-why', say: 'Und du siehst bei jedem Vorschlag, warum er passt.', text: 'Warum dieses Outfit?' },
      { src: 'card', images: ['look6', 'look1'], say: 'Wann entscheidest du, abends oder morgens?', text: 'Abends oder morgens?' },
    ],
    caption: 'Ab 17 Uhr zeigt Tuckly dein Outfit für morgen, nach Wetter und Anlass. Entscheidest du abends oder morgens? Tuckly startet bald: Warteliste über den Link im Profil.',
    tags: TAGS.funktion, search: ['Outfit nach Wetter App', 'was soll ich anziehen'],
  },
  {
    id: 'V09', week: 2, day: 'Mi', pillar: 'schrank', format: 'app', length: 15,
    title: 'Vom Handyfoto zum Produktbild',
    hooks: ['Vorher: Handyfoto. Nachher: Shop-Foto.', 'So sieht dein Schrank als Online-Shop aus.', 'Dein Pulli kann auch schöner.'],
    scenes: [
      { src: 'still', prompt: 'Handyfoto von oben: bordeauxroter Strickpullover leicht zerknittert auf dem ungemachten Bett', say: 'Das ist ein Handyfoto vom Bett.', text: 'Handyfoto' },
      { src: 'card', images: ['p1'], say: 'Und das macht Tuckly daraus.', text: 'Produktbild' },
      { src: 'still', prompt: 'Handyfoto: schwarze Stiefeletten schief auf dem Dielenboden im Flur', say: 'Die Stiefeletten aus dem Flur?', text: 'Handyfoto' },
      { src: 'card', images: ['p2'], say: 'Sehen aus wie im Online-Shop.', text: 'Produktbild' },
      { src: 'app', rec: 'ad-wardrobe', say: 'So wird dein Kleiderschrank zum eigenen Katalog.', text: 'Dein Schrank als Katalog' },
      { src: 'card', images: ['w1', 'w2', 'w8'], cutout: true, say: 'Welches Teil fotografierst du zuerst?', text: 'Welches Teil zuerst?' },
    ],
    caption: 'Foto rein, Produktbild raus. Tuckly erkennt Art, Farbe und oft die Marke und sortiert alles wie in einem Online-Shop. Welches Teil fotografierst du zuerst? Tuckly startet bald: Warteliste über den Link im Profil.',
    tags: TAGS.schrank, search: ['Kleiderschrank digitalisieren', 'Kleiderschrank App kostenlos'],
  },
  {
    id: 'V18', week: 2, day: 'Do', pillar: 'zahlen', format: 'app', length: 14,
    title: 'Was ist dein Schrank wert?',
    hooks: ['Wie viel Geld hängt in deinem Schrank?', 'Dein Schrank in Euro.', 'Rate mal, was dein Schrank noch wert ist.'],
    scenes: [
      { src: 'still', prompt: 'Handyfoto: übervoller offener Kleiderschrank im hellen Schlafzimmer, dicht behängte Stange, hohe Pulloverstapel, keine Personen', say: 'Wie viel Geld hängt eigentlich in deinem Kleiderschrank?', text: 'Dein Schrank in Euro' },
      { src: 'app', rec: 'ad-value', say: 'Tuckly schätzt, was deine Teile aus zweiter Hand noch wert sind.', text: 'Geschätzter Wert' },
      { src: 'app', rec: 'ad-value-item', speed: 1.8, say: 'Gerechnet aus Marke, Art und Zustand.', text: 'Für jedes Teil einzeln' },
      { src: 'card', images: ['w1', 'w5', 'w10'], cutout: true, say: 'Schätz mal, wie viel ist es bei dir?', text: 'Deine Schätzung?' },
    ],
    caption: 'Tuckly schätzt den Wiederverkaufswert deines Schranks aus Marke, Art und Zustand. Was schätzt du bei dir? Tuckly startet bald: Warteliste über den Link im Profil.',
    tags: TAGS.zahlen, search: ['Kleiderschrank Wert', 'Kleidung Wert schätzen'],
  },
  {
    id: 'V11', week: 2, day: 'Fr', pillar: 'koffer', format: 'tilly', length: 17,
    title: '3 Tage Wien mit Handgepäck',
    hooks: ['3 Tage Wien, nur mit Handgepäck.', 'Hör auf, für alle Fälle zu packen.', 'Dein Koffer packt sich fast von selbst.'],
    scenes: [
      { src: 'tilly', say: 'Drei Tage Wien, nur Handgepäck, und du weißt nicht, was mit muss?', text: 'Tilly, unsere Stylistin' },
      { src: 'app', rec: 'ad-trip-new', say: 'Du trägst Ziel und Reisetage ein.', text: 'Ziel und Tage' },
      { src: 'app', rec: 'ad-trip', speed: 2, say: 'Tuckly plant Outfits aus deinem Schrank, passend zum Wetter vor Ort,', text: 'Outfits nach Wetter' },
      { src: 'app', rec: 'ad-trip-pack', say: 'und macht dir eine Packliste zum Abhaken.', text: 'Packliste zum Abhaken' },
      { src: 'card', images: ['look6', 'look4', 'look5'], say: 'Wohin geht deine nächste Reise?', text: 'Wohin geht es?' },
    ],
    caption: 'Tuckly packt deinen Koffer aus deinem eigenen Schrank, nach dem Wetter am Ziel und deiner Koffergröße. Wohin geht deine nächste Reise? Tuckly startet bald: Warteliste über den Link im Profil.',
    tags: TAGS.koffer, search: ['Handgepäck Packliste', 'Koffer packen App'],
  },
  {
    id: 'V23', week: 2, day: 'Sa', pillar: 'schrank', format: 'app', length: 13,
    title: 'Wochenplan am Sonntag',
    hooks: ['Einmal planen, die ganze Woche steht.', 'Sonntag fünf Minuten, Woche entspannt.', 'Montag bis Freitag: steht.'],
    scenes: [
      { src: 'app', rec: 'ad-week', say: 'Einmal planen, und die ganze Woche steht. Ein Outfit für jeden Tag, passend zu Wetter und Anlass.', text: 'Dein Wochenplan' },
      { src: 'app', rec: 'ad-week-swap', say: 'Gefällt dir eins nicht? Tausch es mit einem Tipp.', text: 'Tauschen mit einem Tipp' },
      { src: 'card', images: ['look1', 'look4', 'look5'], say: 'Planst du, oder entscheidest du spontan?', text: 'Planen oder spontan?' },
    ],
    caption: 'Tuckly schlägt für jeden Tag der Woche ein Outfit vor, nach Wetter und Anlass. Planst du, oder entscheidest du spontan? Tuckly startet bald: Warteliste über den Link im Profil.',
    tags: TAGS.schrank, search: ['Outfits für die Woche planen', 'Outfit Planer'],
  },

  // ───────────── Woche 3: Skalieren, 1–2 am Tag ─────────────
  {
    id: 'V13', week: 3, day: 'Mo', pillar: 'anprobe', format: 'app', length: 12,
    title: 'Hose aus dem Shop mit meinem Lieblingspulli',
    hooks: ['Passt die neue Hose zu meinem Lieblingspulli? So sieht man es vorher.', 'Neues Teil, alter Schrank: passt das?', 'Kauf nichts, was zu nichts passt.'],
    scenes: [
      { src: 'app', rec: 'shop-screenshot', text: 'Neue Hose im Shop' },
      { src: 'app', rec: 'shop-verdict', text: 'Kombinierbar mit deinen Teilen?' },
      { src: 'app', rec: 'shop-tryon-result', text: 'Mit deinem Pulli angezogen' },
    ],
    caption: 'Tuckly prüft, ob ein neues Teil zu deinem Schrank passt, und zieht es dir mit deinen eigenen Sachen an.',
    tags: TAGS.anprobe, search: ['passt das zusammen Kleidung', 'Fehlkäufe vermeiden'],
  },
  {
    id: 'V14', week: 3, day: 'Di', pillar: 'funktion', format: 'tilly', length: 24,
    title: 'Tuckly lernt deinen Stil',
    hooks: ['Je öfter du sie nutzt, desto besser kennt sie deinen Stil.', 'Daumen hoch, Daumen runter. Mehr braucht es nicht.', 'Warum schlägt mir die App das vor?'],
    scenes: [
      { src: 'tilly', say: 'Tuckly lernt deinen Stil, aus allem, was du trägst und bewertest.', text: 'Tilly, unsere Stylistin' },
      { src: 'app', rec: 'today-thumbs', say: 'Daumen hoch oder weniger davon.', text: 'Daumen hoch / weniger davon' },
      { src: 'app', rec: 'style-page', say: 'Unter Mein Stil siehst du, was es gelernt hat.', text: 'Mein Stil' },
      { src: 'tilly', say: 'Und bei jedem Vorschlag kannst du fragen: warum?', text: 'Warum dieser Vorschlag?' },
    ],
    caption: 'Tuckly lernt aus deinen Daumen, getragenen Outfits und dem Stil-Quiz. Unter „Mein Stil“ siehst du, was es gelernt hat.',
    tags: TAGS.funktion, search: ['Stil finden App', 'persönlicher Stylist App'],
  },
  {
    id: 'V15', week: 3, day: 'Di', pillar: 'anprobe', format: 'app', length: 9,
    title: 'Ein Teil, fünf Outfits',
    hooks: ['Ein Blazer, fünf Outfits. Alle aus meinem Schrank.', 'Lohnt sich der Blazer? Zähl die Outfits.', 'So viele Outfits stecken in einem Teil.'],
    scenes: [
      { src: 'app', rec: 'garment-outfits', text: '5 Outfits mit einem Teil' },
      { src: 'card', text: 'Tuckly · Outfits aus deinem Schrank' },
    ],
    caption: 'Ein Teil, viele Möglichkeiten. Tuckly zeigt dir, womit du es aus deinem eigenen Schrank kombinieren kannst.',
    tags: TAGS.schrank, search: ['Blazer kombinieren', 'Outfit Ideen Blazer'],
  },
  {
    id: 'V16', week: 3, day: 'Mi', pillar: 'schrank', format: 'app', length: 15,
    title: 'Wischen statt anprobieren',
    hooks: ['Outfit-Tinder, aber für deinen eigenen Schrank.', 'Wisch dich durch deinen Kleiderschrank.', 'Kombis finden ohne Umziehen.'],
    scenes: [
      { src: 'app', rec: 'studio-swipe', text: 'Oberteile wischen' },
      { src: 'app', rec: 'studio-swipe-2', text: 'Hosen wischen' },
      { src: 'app', rec: 'studio-tryon', text: 'Gefällt? Anziehen' },
    ],
    caption: 'Im Tuckly-Studio wischst du durch Oberteile, Hosen und Schuhe und siehst sofort, wie die Kombi wirkt.',
    tags: TAGS.schrank, search: ['Outfit kombinieren App', 'Kleiderschrank App'],
  },
  {
    id: 'V17', week: 3, day: 'Do', pillar: 'anprobe', format: 'app', length: 11,
    title: 'Shop-Anprobe am Laptop',
    hooks: ['Rechtsklick, an Tuckly senden, anprobiert.', 'Shoppen am Laptop? Das musst du kennen.', 'Die Anprobe kommt jetzt in den Browser.'],
    scenes: [
      { src: 'app', rec: 'extension-send', text: 'Rechtsklick im Shop' },
      { src: 'app', rec: 'shop-tryon-result', text: 'Auf dem Handy angezogen' },
    ],
    caption: 'Mit der Tuckly-Erweiterung für Chrome schickst du Teile per Rechtsklick an die App und probierst sie dort an.',
    tags: TAGS.anprobe, search: ['Chrome Erweiterung Mode', 'online anprobieren'],
  },
  {
    id: 'V10', week: 3, day: 'Do', pillar: 'anprobe', format: 'app', length: 10,
    title: 'Teilen aus der Shop-App',
    hooks: ['Teilen, Tuckly, anprobiert. Mehr ist es nicht.', 'Der schnellste Weg, Kleidung anzuprobieren.', 'Aus jeder Shop-App direkt anprobieren.'],
    scenes: [
      { src: 'app', rec: 'share-from-shop', text: 'In der Shop-App auf Teilen' },
      { src: 'app', rec: 'shop-tryon-result', text: 'Tuckly zieht es dir an' },
    ],
    caption: 'Aus jeder Shop-App auf Teilen tippen, Tuckly wählen, fertig. Welchen Shop probierst du zuerst?',
    tags: TAGS.anprobe, search: ['Kleidung anprobieren App', 'Shop Anprobe'],
  },
  {
    id: 'V19', week: 3, day: 'Fr', pillar: 'koffer', format: 'app', length: 14,
    title: 'Handgepäck-Challenge',
    hooks: ['5 Tage Lissabon. Nur Handgepäck. Alles passt.', 'Handgepäck reicht. Wirklich.', 'Packliste für 5 Tage, die in einen Rucksack passt.'],
    scenes: [
      { src: 'app', rec: 'trip-size', text: 'Koffergröße: Handgepäck' },
      { src: 'app', rec: 'trip-capsule', text: '12 Teile, 5 Tage, alle Kombis' },
      { src: 'app', rec: 'trip-packlist', text: 'Packliste' },
    ],
    caption: 'Tuckly packt nach Packmaß: Wähle Handgepäck und bekommst eine Kapsel, die in den Koffer passt. Speicher dir das für deine nächste Reise.',
    tags: TAGS.koffer, search: ['Handgepäck packen', 'Packliste 5 Tage'],
  },
  {
    id: 'V20', week: 3, day: 'Sa', pillar: 'schrank', format: 'tilly', length: 22,
    title: 'Was dir im Schrank fehlt',
    hooks: ['Dein Schrank ist voll. Aber ein Teil fehlt.', 'Das eine Teil, das 10 Outfits möglich macht.', 'Kauf gezielt statt viel.'],
    scenes: [
      { src: 'tilly', say: 'Voller Schrank und trotzdem nichts zum Anziehen? Oft fehlt genau ein Teil.', text: 'Tilly, unsere Stylistin' },
      { src: 'app', rec: 'gaps', say: 'Tuckly zeigt dir, welches Teil die meisten neuen Kombis bringt.', text: 'Was dir fehlt' },
      { src: 'tilly', say: 'So kaufst du gezielt statt viel.', text: 'Gezielt statt viel' },
    ],
    caption: '„Was dir fehlt“ zeigt dir, welches Teil in deinem Schrank die meisten neuen Outfits möglich macht.',
    tags: TAGS.schrank, search: ['Capsule Wardrobe Basics', 'nichts zum Anziehen'],
  },

  // ───────────── Woche 4: Valentinstag-Vorlauf, Partner ─────────────
  {
    id: 'V21', week: 4, day: 'Mo', pillar: 'anprobe', format: 'app', length: 12,
    title: 'Date-Outfit anprobiert',
    hooks: ['Date am Samstag. Drei Outfits, null Umziehen.', 'Welches Outfit fürs erste Date?', 'Date-Outfit in 10 Sekunden entschieden.'],
    scenes: [
      { src: 'app', rec: 'occasion-date', text: 'Anlass: Date' },
      { src: 'app', rec: 'studio-tryon', text: 'Drei Vorschläge, angezogen' },
      { src: 'card', text: 'Welches nimmst du? 1, 2 oder 3' },
    ],
    caption: 'Anlass wählen, Tuckly schlägt Outfits aus deinem Schrank vor und zeigt sie angezogen. Welches würdest du nehmen?',
    tags: TAGS.anprobe, search: ['Date Outfit', 'Outfit erstes Date'],
  },
  {
    id: 'V22', week: 4, day: 'Di', pillar: 'funktion', format: 'tilly', length: 26,
    title: 'Partner-Outfits abstimmen',
    hooks: ['Ihr kommt zur Hochzeit wieder in Farben, die sich beißen?', 'Partnerlook, aber nicht peinlich.', 'Er zieht an, was du rauslegst. Nur digital.'],
    scenes: [
      { src: 'tilly', say: 'Ihr wollt zusammen gut aussehen, aber nicht gleich?', text: 'Tilly, unsere Stylistin' },
      { src: 'app', rec: 'household', say: 'Verbindet eure Schränke unter Partner und Familie.', text: 'Partner & Familie' },
      { src: 'app', rec: 'household-outfit', say: 'Tuckly zeigt Kombis, die farblich und vom Stil zusammenpassen.', text: 'Passend zu mir' },
      { src: 'tilly', say: 'Schick das deinem Partner.', text: 'Schick das deinem Partner' },
    ],
    caption: 'Verbindet eure Schränke und lasst euch Outfits zeigen, die zusammenpassen. Schick das der Person, mit der du zur nächsten Hochzeit gehst.',
    tags: TAGS.funktion, search: ['Partnerlook Outfit', 'Outfit Hochzeitsgast Paar'],
  },
  {
    id: 'V12', week: 4, day: 'Mi', pillar: 'zahlen', format: 'app', length: 14,
    title: 'Ladenhüter finden',
    hooks: ['Diese 9 Teile hab ich seit einem Jahr nicht getragen.', 'Dein Schrank weiß, was du nie anziehst.', 'Ausmisten ohne Bauchgefühl.'],
    scenes: [
      { src: 'app', rec: 'shelf', text: 'Lange nicht getragen' },
      { src: 'app', rec: 'archive', text: 'Aussortieren mit einem Tipp' },
      { src: 'card', text: 'Wiederherstellen jederzeit möglich' },
    ],
    caption: 'Tuckly merkt sich, was du trägst, und zeigt dir die Ladenhüter. Aussortieren geht mit einem Tipp und lässt sich rückgängig machen.',
    tags: TAGS.zahlen, search: ['Ausmisten Kleiderschrank Tipps', 'Ladenhüter Kleidung'],
  },
  {
    id: 'V24', week: 4, day: 'Do', pillar: 'anprobe', format: 'app', length: 10,
    title: 'Lohnt sich der Kauf?',
    hooks: ['Bevor du auf Kaufen tippst, mach das.', 'Ich frag jetzt meine App, ob ich das kaufen soll.', 'Kaufen oder lassen?'],
    scenes: [
      { src: 'app', rec: 'shop-screenshot', text: 'Im Warenkorb' },
      { src: 'app', rec: 'shop-verdict', text: 'Tucklys Urteil gegen deinen Schrank' },
    ],
    caption: 'Tuckly prüft ein Shop-Teil gegen deinen Schrank: Wie oft kannst du es kombinieren, hast du schon etwas Ähnliches?',
    tags: TAGS.anprobe, search: ['Fehlkäufe vermeiden', 'Kaufentscheidung Mode'],
  },
  {
    id: 'V25', week: 4, day: 'Do', pillar: 'zahlen', format: 'app', length: 12,
    title: 'Trage-Serie',
    hooks: ['Tag 21: Ich hab jeden Tag ein Outfit eingetragen.', 'Was 3 Wochen Outfit-Tagebuch zeigen.', 'Mein Schrank in Zahlen nach 3 Wochen.'],
    scenes: [
      { src: 'app', rec: 'habit', text: 'Serie und Wochenübersicht' },
      { src: 'app', rec: 'stats', text: 'Meistgetragen, nie getragen' },
    ],
    caption: 'Ein Tipp auf „Heute getragen“ reicht. Nach ein paar Wochen siehst du, was du wirklich trägst.',
    tags: TAGS.zahlen, search: ['Outfit Tagebuch', 'Kleidung tracken'],
  },
  {
    id: 'V26', week: 4, day: 'Fr', pillar: 'koffer', format: 'tilly', length: 24,
    title: 'Buchung rein, Koffer gepackt',
    hooks: ['Hotel gebucht? Teil die Buchung mit Tuckly.', 'Aus der Buchungsbestätigung wird eine Packliste.', 'Booking-Link rein, Koffer raus.'],
    scenes: [
      { src: 'tilly', say: 'Hotel gebucht? Dann teil die Buchung einfach mit Tuckly.', text: 'Tilly, unsere Stylistin' },
      { src: 'app', rec: 'trip-share', say: 'Ort und Daten werden übernommen.', text: 'Ort + Daten übernommen' },
      { src: 'app', rec: 'trip-capsule', say: 'Und die Outfits für jeden Reisetag stehen.', text: 'Outfits je Tag' },
      { src: 'tilly', say: 'Speicher dir das für den Sommerurlaub.', text: 'Speichern' },
    ],
    caption: 'Buchungslink oder Buchungstext teilen, Tuckly übernimmt Ort und Daten und packt nach dem Wetter vor Ort.',
    tags: TAGS.koffer, search: ['Packliste Urlaub', 'Koffer packen App'],
  },

  // ───────────── Woche 5: Fasching, Saisonwechsel-Vorlauf ─────────────
  {
    id: 'V27', week: 5, day: 'Mo', pillar: 'anprobe', format: 'app', length: 12,
    title: 'Vorher-nachher: Shop gegen Anprobe',
    hooks: ['Links Shop, rechts ich. Welche Version überzeugt?', 'Shop-Foto lügt nicht. Oder?', 'So sieht es nicht am Model aus, sondern an dir.'],
    scenes: [
      { src: 'app', rec: 'shop-screenshot', text: 'Model im Shop' },
      { src: 'app', rec: 'shop-tryon-result', text: 'An deinem Modell' },
    ],
    caption: 'Model im Shop gegen dein Modell in Tuckly. Hilft dir das beim Entscheiden?',
    tags: TAGS.anprobe, search: ['virtuelle Anprobe', 'Kleidung online anprobieren'],
  },
  {
    id: 'V28', week: 5, day: 'Di', pillar: 'funktion', format: 'tilly', length: 24,
    title: 'Mehrere Teile mit einem Foto',
    hooks: ['Ein Foto, sechs Teile im Schrank.', 'Leg alles aufs Bett. Ein Foto. Fertig.', 'Schrank digitalisieren in Rekordzeit.'],
    scenes: [
      { src: 'tilly', say: 'Keine Lust, jedes Teil einzeln zu fotografieren?', text: 'Tilly, unsere Stylistin' },
      { src: 'app', rec: 'group-photo', say: 'Leg mehrere Teile hin und mach ein Foto.', text: 'Ein Foto, mehrere Teile' },
      { src: 'app', rec: 'group-select', say: 'Tuckly findet jedes Teil einzeln.', text: 'Teile auswählen' },
      { src: 'app', rec: 'wardrobe-scroll', say: 'Und legt sie sauber in deinen Schrank.', text: 'Fertig im Schrank' },
    ],
    caption: 'Mit dem Gruppenfoto nimmst du mehrere Teile auf einmal auf. Tuckly findet jedes Teil und macht ein eigenes Produktbild daraus.',
    tags: TAGS.funktion, search: ['Kleiderschrank digitalisieren schnell', 'Kleidung fotografieren App'],
  },
  {
    id: 'V29', week: 5, day: 'Mi', pillar: 'schrank', format: 'app', length: 14,
    title: 'Termin im Kalender, Outfit steht',
    hooks: ['Bewerbungsgespräch morgen? Tuckly hat es im Kalender gesehen.', 'Dein Kalender weiß, was du anziehen solltest.', 'Termin morgen, Outfit heute Abend.'],
    scenes: [
      { src: 'app', rec: 'calendar-occasion', text: 'Termin erkannt' },
      { src: 'app', rec: 'tomorrow', text: 'Outfit passend zum Anlass' },
    ],
    caption: 'Wenn du es erlaubst, liest Tuckly deine Termine auf dem Handy und schlägt passende Outfits vor. Die Termine bleiben auf dem Gerät.',
    tags: TAGS.schrank, search: ['Outfit Bewerbungsgespräch', 'Outfit für Termin'],
  },
  {
    id: 'V30', week: 5, day: 'Do', pillar: 'anprobe', format: 'app', length: 9,
    title: 'Sale-Fund oder Fehlkauf?',
    hooks: ['Minus 60 %. Aber passt es zu irgendwas?', 'Sale ist nur ein Schnäppchen, wenn du es trägst.', 'Sale-Check in 9 Sekunden.'],
    scenes: [
      { src: 'app', rec: 'shop-verdict', text: 'Passt zu deinem Schrank?' },
      { src: 'app', rec: 'shop-tryon-result', text: 'Angezogen' },
    ],
    caption: 'Schnäppchen sind nur Schnäppchen, wenn du sie trägst. Tuckly prüft vor dem Kauf, womit du es kombinieren kannst.',
    tags: TAGS.anprobe, search: ['Sale Fehlkauf', 'Schnäppchen Mode'],
  },
  {
    id: 'V07', week: 5, day: 'Do', pillar: 'anprobe', format: 'app', length: 12,
    title: 'Mantel aus dem Shop an mir',
    hooks: ['Dieser Mantel kostet 189 €. Ich hab ihn erst virtuell anprobiert.', 'Bevor du diesen Mantel bestellst: schau erst so.', 'Shop-Foto vs. an dir.'],
    scenes: [
      { src: 'app', rec: 'shop-screenshot', text: 'Shop-Foto' },
      { src: 'app', rec: 'shop-tryon-result', text: 'An dir' },
      { src: 'app', rec: 'shop-verdict', text: 'Passt zu 6 Teilen in deinem Schrank' },
    ],
    caption: 'Shop-Foto gegen Anprobe. Tuckly zeigt dir, wie der Mantel an dir wirkt und womit du ihn kombinieren kannst, bevor du bestellst.',
    tags: TAGS.anprobe, search: ['Mantel anprobieren online', 'virtuelle Anprobe App'],
  },
  {
    id: 'V32', week: 5, day: 'Fr', pillar: 'koffer', format: 'app', length: 16,
    title: 'Rundreise mit drei Orten',
    hooks: ['Drei Städte, drei Wetter, ein Koffer.', 'Rundreise packen ist schwer. Außer so.', 'Rom, Florenz, Venedig: was muss rein?'],
    scenes: [
      { src: 'app', rec: 'trip-stops', text: 'Mehrere Orte' },
      { src: 'app', rec: 'trip-weather', text: 'Wetter je Ort' },
      { src: 'app', rec: 'trip-reserve', text: 'Für alle Fälle: 2 Reserveteile' },
    ],
    caption: 'Bei Rundreisen holt Tuckly das Wetter für jeden Ort und packt für Regen oder Kälte höchstens zwei begründete Reserveteile dazu.',
    tags: TAGS.koffer, search: ['Rundreise packen', 'Italien Rundreise Packliste'],
  },

  // ───────────── Woche 6: Saisonwechsel, Familie ─────────────
  {
    id: 'V33', week: 6, day: 'Mo', pillar: 'anprobe', format: 'app', length: 12,
    title: 'Frühlingsjacke vorab anprobiert',
    hooks: ['Frühlingsjacke gesucht? Erst anprobieren, dann bestellen.', 'Die Jacke für März, getestet im Februar.', 'Diese Jacke oder doch die andere?'],
    scenes: [
      { src: 'app', rec: 'shop-tryon-a', text: 'Jacke 1' },
      { src: 'app', rec: 'shop-tryon-b', text: 'Jacke 2' },
      { src: 'card', text: '1 oder 2?' },
    ],
    caption: 'Zwei Frühlingsjacken, virtuell anprobiert. Welche nimmst du?',
    tags: TAGS.anprobe, search: ['Frühlingsjacke Damen', 'Jacke anprobieren'],
  },
  {
    id: 'V34', week: 6, day: 'Di', pillar: 'funktion', format: 'tilly', length: 26,
    title: 'Kinderkleidung im Blick',
    hooks: ['Passt die Winterjacke vom Kind nächsten Winter noch?', 'Kinder wachsen schneller als dein Überblick.', 'Was ist dem Kind schon zu klein?'],
    scenes: [
      { src: 'tilly', say: 'Kinder wachsen schneller, als man nachkaufen kann.', text: 'Tilly, unsere Stylistin' },
      { src: 'app', rec: 'child', say: 'Mit Kinderprofilen hast du Größen und Teile im Blick.', text: 'Kinderprofil' },
      { src: 'app', rec: 'child-growth', say: 'Tuckly zeigt, was bald zu klein wird.', text: 'Mitwachsen' },
      { src: 'tilly', say: 'Schick das einer Mama, die gerade ausmistet.', text: 'Schick es weiter' },
    ],
    caption: 'In Kinderprofilen trägst du Größen und Teile ein und siehst, was bald zu klein wird. Ohne Fotos von Kindern, ohne KI.',
    tags: ['#tuckly', '#kinderkleidung', '#mamaleben', '#ausmisten', '#familienorganisation'], search: ['Kinderkleidung Größen Überblick', 'Kinderkleidung organisieren'],
  },
  {
    id: 'V35', week: 6, day: 'Mi', pillar: 'schrank', format: 'app', length: 14,
    title: 'Saisonwechsel ohne Chaos',
    hooks: ['Winter raus, Frühling rein. Und die App weiß Bescheid.', 'Saisonwechsel im Kleiderschrank, so geht er digital.', 'Was kommt in die Kiste?'],
    scenes: [
      { src: 'app', rec: 'season', text: 'Tuckly fragt beim Saisonwechsel' },
      { src: 'app', rec: 'wardrobe-scroll', text: 'Eingelagert, aber nicht vergessen' },
    ],
    caption: 'Beim Saisonwechsel schlägt Tuckly vor, was eingelagert werden kann. Für den Koffer bleibt alles sichtbar.',
    tags: TAGS.schrank, search: ['Saisonwechsel Kleiderschrank', 'Winterkleidung einlagern'],
  },
  {
    id: 'V36', week: 6, day: 'Do', pillar: 'anprobe', format: 'app', length: 10,
    title: 'Freundin fragt: passt das?',
    hooks: ['Meine Freundin schickt mir Shop-Links. Ich schick Anproben zurück.', 'Shoppen mit der Freundin, nur per Handy.', 'Teilen statt raten.'],
    scenes: [
      { src: 'app', rec: 'share-from-shop', text: 'Link geteilt' },
      { src: 'app', rec: 'shop-tryon-result', text: 'Anprobe als Bild' },
    ],
    caption: 'Shop-Link teilen, Tuckly zieht es an, Bild zurückschicken. Mit wem shoppst du per Handy?',
    tags: TAGS.anprobe, search: ['Shoppen mit Freundin', 'virtuelle Anprobe'],
  },
  {
    id: 'V37', week: 6, day: 'Do', pillar: 'funktion', format: 'tilly', length: 20,
    title: 'Was kostet Tuckly?',
    hooks: ['Was kostet Tuckly eigentlich?', 'Kostenlos, und was ist das Abo?', 'Ehrliche Antwort: kostenlos oder nicht?'],
    scenes: [
      { src: 'tilly', say: 'Was kostet Tuckly? Bis 40 Teile dauerhaft kostenlos.', text: 'Tilly, unsere Stylistin' },
      { src: 'app', rec: 'plans', say: 'Mit Plus bekommst du Live-Wetter, das Studio und mehr Anproben.', text: 'Plus und Premium' },
      { src: 'tilly', say: 'Probier es erst kostenlos aus.', text: 'Erst kostenlos testen' },
    ],
    caption: 'Ehrliche Antwort: Bis 40 Teile ist Tuckly dauerhaft kostenlos. Plus und Premium schalten Live-Wetter, Studio und mehr Anproben frei. Preise in der App.',
    tags: TAGS.funktion, search: ['Kleiderschrank App kostenlos', 'Tuckly Preis'],
  },
  {
    id: 'V38', week: 6, day: 'Fr', pillar: 'koffer', format: 'app', length: 14,
    title: 'Kofferpacken für die Familie',
    hooks: ['Familienurlaub: ein Koffer für alle?', 'Packliste für die ganze Familie in einer App.', 'Kinder packen nicht selbst. Tuckly schon.'],
    scenes: [
      { src: 'app', rec: 'trip-family', text: 'Familien-Koffer' },
      { src: 'app', rec: 'trip-packlist', text: 'Eine Liste für alle' },
    ],
    caption: 'Mit Kinderprofilen packt Tuckly auch für die Kinder mit, nach Größe und Wetter.',
    tags: TAGS.koffer, search: ['Packliste Familienurlaub', 'Koffer packen Kinder'],
  },
  {
    id: 'V39', week: 6, day: 'Sa', pillar: 'schrank', format: 'tilly', length: 20,
    title: 'Morgenroutine mit Tuckly',
    hooks: ['Meine Morgenroutine hat jetzt einen Schritt weniger.', '7:00 Uhr, Outfit steht.', 'Kein Outfit-Stress vor der Arbeit.'],
    scenes: [
      { src: 'tilly', say: 'Der Wecker klingelt, und das Outfit steht schon.', text: 'Tilly, unsere Stylistin' },
      { src: 'app', rec: 'today', say: 'Ein Blick auf Heute: Wetter, Outfit, fertig.', text: 'Heute' },
      { src: 'app', rec: 'worn-today', say: 'Ein Tipp auf Heute getragen, und Tuckly lernt mit.', text: 'Heute getragen' },
    ],
    caption: 'Heute öffnen, Outfit sehen, anziehen. Ein Tipp auf „Heute getragen“ und Tuckly lernt deinen Stil mit.',
    tags: TAGS.schrank, search: ['Morgenroutine', 'Outfit für die Arbeit'],
  },
  {
    id: 'V40', week: 6, day: 'So', pillar: 'zahlen', format: 'app', length: 12,
    title: 'Kosten pro Tragen',
    hooks: ['Teure Jacke, 40-mal getragen: 2 € pro Tragen.', 'Billig gekauft ist nicht günstig getragen.', 'Rechne mal pro Tragen.'],
    scenes: [
      { src: 'app', rec: 'garment-detail', text: 'Getragen und Wert je Teil' },
      { src: 'card', text: 'Gut gekauft ist, was du oft trägst' },
    ],
    caption: 'Tuckly zählt, wie oft du jedes Teil trägst. So siehst du, welche Käufe sich gelohnt haben.',
    tags: TAGS.zahlen, search: ['cost per wear', 'nachhaltig Kleidung kaufen'],
  },
];

// Karussells für Instagram (4:5) und TikTok-Fotomodus (9:16), aus App-Bildern und Nano-Banana-Bildern.
export const carousels = [
  { id: 'K01', week: 1, title: '5 Regeln fürs Ausmisten im Januar', slides: ['5 Regeln fürs Ausmisten', 'Seit 12 Monaten nicht getragen? Raus.', 'Passt nicht mehr? Kein „vielleicht wieder“.', 'Doppelt? Behalte das bessere.', 'Unsicher? Erst 30 Tage einlagern.', 'Tuckly zeigt dir die Ladenhüter automatisch'], prompt: 'Flatlay heller Holzboden, gefaltete Wollpullover in Creme und Camel, Kiste, natürliches Licht, keine Logos' },
  { id: 'K02', week: 2, title: 'Packliste Skiurlaub 5 Tage', slides: ['Packliste Skiurlaub, 5 Tage', 'Unten: 2 Funktionsshirts, 1 Fleece', 'Abends: 2 Pullover, 1 Jeans, 1 Hose', 'Schuhe: Winterstiefel, Hausschuhe', 'Extras: Mütze, Handschuhe, Sonnencreme', 'Tuckly packt das aus deinem Schrank'], prompt: 'Offener Koffer mit Winterkleidung in Creme und Grau, Skibrille, Holzhütten-Licht, keine Logos' },
  { id: 'K03', week: 3, title: '1 Blazer, 5 Outfits', slides: ['1 Blazer, 5 Outfits', 'Büro: Blazer, Bluse, Stoffhose', 'Casual: Blazer, Shirt, Jeans', 'Abend: Blazer, Kleid', 'Wochenende: Blazer, Strick, Sneaker', 'Tuckly zeigt deine Kombis'], prompt: 'App-Bilder aus Tuckly (Studio), keine KI-Bilder nötig' },
  { id: 'K04', week: 3, title: 'Capsule Wardrobe: 15 Teile für den Winter', slides: ['15 Teile, 40 Outfits', 'Oben: 6', 'Unten: 4', 'Darüber: 2', 'Schuhe: 3', 'In Tuckly unter „Was dir fehlt“'], prompt: 'Kleiderstange mit 15 Teilen in Creme, Camel, Schwarz, Weiß, minimalistisch, keine Logos' },
  { id: 'K05', week: 4, title: 'Date-Outfits nach Ort', slides: ['Date-Outfit nach Ort', 'Café: Strick und Jeans', 'Restaurant: Kleid und Blazer', 'Kino: bequem, aber nicht Jogginghose', 'Spaziergang: Mantel und Sneaker', 'Tuckly: Anlass „Date“'], prompt: 'Café-Tisch mit zwei Tassen, Mantel über Stuhl, warmes Licht, keine Personen, keine Logos' },
  { id: 'K06', week: 4, title: 'Hochzeitsgast-Regeln', slides: ['Hochzeitsgast: 5 Regeln', 'Kein Weiß, kein Creme', 'Dresscode lesen', 'Bequeme Schuhe einpacken', 'Jacke für den Abend', 'Tuckly: Anlass „Hochzeit“'], prompt: 'Gedeckter Hochzeitstisch mit Blumen, Tageslicht, keine Personen, keine Logos' },
  { id: 'K07', week: 5, title: 'Sale-Check in 4 Fragen', slides: ['Sale-Check in 4 Fragen', 'Würde ich es zum vollen Preis kaufen?', 'Passt es zu 3 Teilen, die ich habe?', 'Habe ich schon etwas Ähnliches?', 'Trage ich es diesen Monat?', 'Tuckly prüft das für dich'], prompt: 'Einkaufstüte aus Papier und Preisschild, neutraler Hintergrund, keine Logos' },
  { id: 'K08', week: 5, title: 'Rundreise Italien packen', slides: ['Rundreise Italien, 7 Tage', 'Leichte Lagen statt dicker Jacke', 'Ein Kleid für den Abend', 'Bequeme Schuhe für Kopfsteinpflaster', 'Tuch für Kirchen', 'Tuckly: Wetter je Ort'], prompt: 'Koffer auf Terrasse mit Blick auf toskanische Hügel, Morgenlicht, keine Personen, keine Logos' },
  { id: 'K09', week: 6, title: 'Kinderkleidung: Was bald zu klein ist', slides: ['Kinderkleidung im Griff', 'Größe notieren, nicht raten', 'Saison vorausdenken', 'Zu klein? Weitergeben', 'Familien-Koffer packen', 'Tuckly: Kinderprofile'], prompt: 'Gefaltete Kinderkleidung in Pastell auf weißem Bett, keine Personen, keine Logos' },
  { id: 'K10', week: 6, title: 'Saisonwechsel in 5 Schritten', slides: ['Saisonwechsel in 5 Schritten', 'Alles raus', 'Waschen, flicken, aussortieren', 'Winter einlagern', 'Frühling nach vorne', 'Tuckly merkt sich, was wo ist'], prompt: 'Aufbewahrungsboxen aus Stoff, Kleiderstange mit Frühlingsfarben, helles Licht, keine Logos' },
  { id: 'K11', week: 2, title: 'Outfit nach Temperatur', slides: ['Was ziehe ich bei … an?', 'Unter 0 °C: Mantel, Strick, Stiefel', '0–10 °C: Wolljacke, Lagen', '10–18 °C: Trench, Hemd', 'Über 18 °C: Kleid, Sneaker', 'Tuckly macht das jeden Morgen'], prompt: 'Thermometer-Grafik im Tuckly-Stil, warme Creme-Töne, keine Logos' },
  { id: 'K12', week: 1, title: 'So funktioniert Tuckly in 5 Schritten', slides: ['Tuckly in 5 Schritten', 'Teile fotografieren', 'Outfit für heute', 'Im Studio kombinieren', 'Shop-Teile anprobieren', 'Koffer packen'], prompt: 'App-Bilder aus Tuckly, keine KI-Bilder nötig' },
];

// KI-Clip als Einstieg (erste 2–3 s unter dem Hook), wo ein Stimmungsbild stärker hält als ein App-Bildschirm.
// Nur Stimmung (Orte, Licht, Hände, Kleidung ohne Gesicht), nie eine angebliche Nutzerin und nie ein App-Ergebnis.
const OPENERS = {
  V19: 'Gelbe Straßenbahn fährt durch eine steile Gasse in Lissabon, Abendsonne, Handkamera-Gefühl, keine erkennbaren Gesichter, keine Logos',
  V21: 'Gedeckter Restauranttisch für zwei mit Kerze, Abendlicht, langsame Kamerafahrt, keine Personen, keine Logos',
  V26: 'Hände legen einen gefalteten Leinenpullover in einen offenen Koffer auf einem hellen Bett, Tageslicht, Nahaufnahme, keine Gesichter, keine Logos',
  V32: 'Zugfenster mit vorbeiziehender Toskana-Landschaft, Morgenlicht, ruhige Bewegung, keine Personen, keine Logos',
  V35: 'Hände falten einen dicken Wollpullover und legen ihn in eine Stoffbox, Frühlingslicht, Nahaufnahme, keine Gesichter, keine Logos',
  V39: 'Wecker auf Nachttisch zeigt 7:00, Morgensonne fällt auf einen Stuhl mit bereitgelegtem Outfit, ruhige Kamerafahrt, keine Personen, keine Logos',
};
for (const v of videos) if (OPENERS[v.id]) v.scenes.unshift({ src: 'broll', prompt: OPENERS[v.id], text: '' });
