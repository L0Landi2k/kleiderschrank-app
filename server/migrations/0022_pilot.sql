-- Pilottest: Tester-Zugang (review.ts) und Fehlermeldungen aus der App (feedback.ts).
-- Tester-Zugang: Premium mit eigenem, festem Kostenrahmen bis zu diesem Zeitpunkt (ms).
ALTER TABLE users ADD COLUMN tester_until INTEGER;

-- Meldungen („Fehler melden“). Bilder liegen in R2 unter <konto-id>/feedback/<id>/<n> und gehen mit dem Konto.
CREATE TABLE feedback (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  -- bug | idea | praise
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  -- App-Version, Gerät, Bereich usw. (JSON, geprüfte Felder)
  context TEXT NOT NULL,
  images INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX feedback_created ON feedback (created_at);
CREATE INDEX feedback_user ON feedback (user_id);
