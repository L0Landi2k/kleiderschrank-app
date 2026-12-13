-- Warteliste der Landingpage tuckly.de (site/worker.ts). Eine Zeile je E-Mail-Adresse.
CREATE TABLE waitlist (
  email TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  -- Version des Einwilligungstexts, dem zugestimmt wurde (site/build.mjs)
  consent TEXT NOT NULL,
  source TEXT,
  -- Gekürzter Hash aus IP + Tag (Missbrauchsbremse), keine IP im Klartext
  ip_hash TEXT,
  confirmed_at INTEGER,
  unsubscribed_at INTEGER
);
CREATE INDEX waitlist_ip ON waitlist (ip_hash, created_at);
