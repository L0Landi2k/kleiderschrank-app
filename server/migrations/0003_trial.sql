-- Testphase statt dauerhaft kostenloser Stufe.
-- trial_started_at: Beginn der Testphase (bei einem Gerät, das schon einmal getestet hat: dessen erster Start).
ALTER TABLE users ADD COLUMN trial_started_at INTEGER;
-- Gehashte Geräte-Kennung (Schutz gegen „neu installieren = neue Testphase“).
ALTER TABLE users ADD COLUMN device_hash TEXT;
CREATE INDEX users_device ON users (device_hash);
-- Bestehende Konten starten ihre Testphase mit dieser Umstellung, nicht rückwirkend.
UPDATE users SET trial_started_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE trial_started_at IS NULL;

-- Geräte, die schon eine Testphase hatten. Bleibt bei Kontolöschung bestehen (nur Hash, keine Kontodaten).
CREATE TABLE trial_devices (
  hash TEXT PRIMARY KEY,
  trial_started_at INTEGER NOT NULL,
  accounts INTEGER NOT NULL DEFAULT 1
);

-- Neue Konten je (gehashter) IP-Adresse und Tag, gegen massenhaftes Anlegen.
CREATE TABLE signups (
  ip_hash TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ip_hash, day)
);
