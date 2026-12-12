-- Kostenschutz (src/guard.ts): Ausgaben- und Anfragezähler, Auffälligkeiten, änderbare Grenzwerte.

-- Zähler je Schlüssel und Zeitfenster: Ausgaben in US-Dollar (global, Testphasen, je Konto) und Anfragen (je Konto, je IP).
CREATE TABLE guard_counters (
  key TEXT NOT NULL,
  win TEXT NOT NULL,
  n REAL NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (key, win)
);
CREATE INDEX guard_counters_expiry ON guard_counters (expires_at);

-- Auffälligkeiten (Limit erreicht, abgelehnte Anfragen, Notbremse) für Auswertung und Warnungen.
CREATE TABLE guard_events (
  at INTEGER NOT NULL,
  type TEXT NOT NULL,
  user_id TEXT,
  ip_hash TEXT,
  detail TEXT
);
CREATE INDEX guard_events_at ON guard_events (at);

-- Grenzwerte zur Laufzeit (ohne Deploy) über /v1/admin/guard; genau eine Zeile.
CREATE TABLE guard_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
