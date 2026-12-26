// Füllt den Demo-Schrank mit realistischer Trage-Historie (Nov + Dez 2026), Marken und Favoriten
module.exports = function seed(s) {
  // Teile, die in Werbebildern unpassend wirken (Keilstiefel, Herren-Schnürschuhe, Kappen), bleiben draußen
  s.garments = s.garments.filter((g) => !/Baskenmütze|Baseballcap|Keilstiefel|Schnürschuhe/.test(g.name));
  const by = (n) => s.garments.find((g) => g.name.startsWith(n));
  // Reihenfolge im Schrank: Kleidung vorne, Taschen hinten
  const order = ['Cremefarbene Tweed','Schwarzer Rollkragen','Beige Baumwollhose','Cognacfarbene','Navy Strickblazer','Blaue Skinny','Camel Nubuk','Cremefarbene Spitzenbluse','Magenta Etuikleid','Graue Melange','Olivgrüne Bomberjacke','Weißes Basic','Schwarzer Skaterrock','Schwarze Leder-Keil','Dunkelgrauer Feinstrick','Rosé Stoffhose'];
  const base = Date.parse('2026-12-12T10:00:00Z');
  s.garments.forEach((g, i) => { g.createdAt = base - 60000 * (100 + i); });
  order.forEach((n, i) => { const g = by(n); if (g) g.createdAt = base - 60000 * i; });
  const outfits = [
    ['Schwarzer Rollkragen','Beige Baumwollhose','Camel Nubuk','Cognacfarbene'],
    ['Navy Strickblazer','Weißes Basic','Blaue Skinny','Cremeweiße Low-Top'],
    ['Cremefarbene Tweed','Schwarzer Rollkragen','Schwarzer Skaterrock','Camel Nubuk'],
    ['Dunkelgrauer Feinstrick','Graue Melange','Camel Nubuk','Cognacfarbene'],
    ['Olivgrüne Bomberjacke','Weißes Basic','Blaue Skinny','Cremeweiße Low-Top'],
    ['Magenta Etuikleid','Hellgraue perforierte','Schwarze Clutch'],
    ['Cremefarbene Spitzenbluse','Dunkelblauer Jeans-Bleistift','Camel Nubuk'],
    ['Schwarzer Rollkragen','Rosé Stoffhose','Camel Nubuk','Beiger Canvas'],
  ];
  const log = [];
  let k = 0;
  for (let d = new Date('2026-11-01'); d <= new Date('2026-12-12'); d.setDate(d.getDate() + 1)) {
    const day = d.toISOString().slice(0, 10);
    // Lücken: einige Tage im November ohne Eintrag, Dezember durchgehend (Serie)
    if (d < new Date('2026-12-01') && [3, 9, 15, 21, 27].includes(d.getDate())) continue;
    const ids = outfits[k++ % outfits.length].map(by).filter(Boolean).map((g) => g.id);
    log.push({ id: 'w_' + day, date: day, garmentIds: ids, occasion: 'casual' });
  }
  s.wearLog = log.reverse();
  for (const g of s.garments) {
    const mine = s.wearLog.filter((w) => w.garmentIds.includes(g.id));
    g.wearCount = mine.length;
    if (mine.length) g.lastWornAt = mine[0].date;
  }
  by('Cognacfarbene').favorite = true; by('Cremefarbene Tweed').favorite = true; by('Schwarzer Rollkragen').favorite = true;
  const brands = {'Cremefarbene Tweed':'Zara','Schwarzer Rollkragen':'COS','Beige Baumwollhose':'Massimo Dutti','Cognacfarbene':'Coccinelle','Navy Strickblazer':'Zara','Blaue Skinny':"Levi's",'Camel Nubuk':'Gant','Olivgrüne Bomberjacke':'Arket','Weißes Basic':'COS','Schwarze Leder-Keil':'Tamaris','Magenta Etuikleid':'Hugo Boss'};
  for (const [n, b] of Object.entries(brands)) { const g = by(n); if (g) g.brand = b; }
  s.profile.styleQuizDismissed = true;
  s.profile.navHintSeen = true;
  s.recapSeen = s.recapSeen || undefined;
  return s;
};
