-- Neupreis-Suche: Ergebnis je Marke + Art + Damen/Herren, geteilt über alle Konten.
CREATE TABLE price_cache (
  key TEXT PRIMARY KEY,
  price REAL,
  low REAL,
  high REAL,
  source TEXT,
  found_at INTEGER NOT NULL
);
