-- Nutzerkonten. Anmeldung zunächst anonym pro Gerät; das Token wird nur gehasht gespeichert.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  recovery_hash TEXT UNIQUE,
  created_at INTEGER NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free',
  billing_period TEXT,
  plan_expires_at INTEGER,
  plan_updated_at INTEGER
);

-- Teile, für die KI-Leistungen abgerufen wurden (Schrankgröße und Obergrenzen je Teil).
CREATE TABLE garments (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER,
  shop INTEGER NOT NULL DEFAULT 0,
  analyses INTEGER NOT NULL DEFAULT 0,
  photos INTEGER NOT NULL DEFAULT 0,
  checks INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id)
);

-- Zähler für Kontingente; period = 'YYYY-MM' oder 'lifetime'.
CREATE TABLE counters (
  user_id TEXT NOT NULL,
  key TEXT NOT NULL,
  period TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, key, period)
);

-- Kostenprotokoll aller KI-Aufrufe (für die Auswertung der Wirtschaftlichkeit).
CREATE TABLE usage (
  user_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  kind TEXT NOT NULL,
  model TEXT NOT NULL,
  cost_usd REAL NOT NULL,
  ref TEXT
);
CREATE INDEX usage_user_at ON usage (user_id, at);
