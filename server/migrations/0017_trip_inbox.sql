-- Reise aus einer weitergeleiteten Buchungsmail (schema.org LodgingReservation/FlightReservation):
-- nur Ort(e) und Daten als Entwurf, bis die App ihn abholt (dann gelöscht). Regeln in src/domain/tripShare.ts.
CREATE TABLE trip_inbox (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  draft TEXT NOT NULL
);
CREATE INDEX trip_inbox_user ON trip_inbox (user_id, created_at);
