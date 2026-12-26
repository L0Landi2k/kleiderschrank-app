-- Nutzung je Funktion (src/metrics.ts): an welchen Tagen ein Konto einen Schritt gemacht hat, damit der Bericht
-- „wie viele Nutzerinnen, wie oft“ je Funktion zeigen kann. Nur Schritt-Namen aus APP_EVENTS, keine Inhalte.
-- Nach 400 Tagen gelöscht (Zeitjob), mit dem Konto gelöscht.
CREATE TABLE metric_use (
  day TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (day, user_id, name)
);
CREATE INDEX metric_use_user ON metric_use (user_id);
CREATE INDEX metric_use_name ON metric_use (name, day);
