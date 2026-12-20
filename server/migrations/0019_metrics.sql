-- Nutzungsmessung (src/metrics.ts, Regeln in src/domain/metrics.ts): anonym, eigener Server, keine Inhalte.

-- Erstes Erreichen eines Schritts je Konto (Trichter, Kohorten). Wird mit dem Konto gelöscht.
CREATE TABLE metric_marks (
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, name)
);
CREATE INDEX metric_marks_name ON metric_marks (name, at);

-- Zähler je Tag (UTC), Ereignis, Unterart und Gruppe (free/trial/paid). n = Anzahl bzw. Betrag (Erlös in USD).
-- Ohne Konto-Bezug, bleibt nach Kontolöschung als reine Summe.
CREATE TABLE metric_daily (
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT '',
  bucket TEXT NOT NULL DEFAULT '',
  n REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (day, name, kind, bucket)
);

-- Aktive Tage je Konto (DAU/WAU/MAU, Wiederkehr der Kohorten). Nach 400 Tagen gelöscht, mit dem Konto gelöscht.
CREATE TABLE metric_active (
  day TEXT NOT NULL,
  user_id TEXT NOT NULL,
  bucket TEXT NOT NULL,
  PRIMARY KEY (day, user_id)
);
CREATE INDEX metric_active_user ON metric_active (user_id);

-- Bestehende Konten zählen als angelegt am Tag ihrer Anlage.
INSERT OR IGNORE INTO metric_marks (user_id, name, at) SELECT id, 'signup', created_at FROM users;
