-- Automatisches Posten auf Instagram (Worker „tuckly-instagram“, instagram/worker.ts). Keine Nutzerdaten.
-- Stand je Beitrag aus instagram/beitraege.json. Der Eintrag wird vor dem ersten Aufruf angelegt, damit nie doppelt gepostet wird.
CREATE TABLE ig_posts (
  id TEXT PRIMARY KEY,
  state TEXT NOT NULL,          -- anlegen, verarbeiten, posten, live, fehler, verpasst
  container TEXT,
  media_id TEXT,
  permalink TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  updated_at INTEGER NOT NULL,
  published_at INTEGER
);

-- Verlängerter Zugang (genau eine Zeile), verschlüsselt mit dem Secret INSTAGRAM_TOKEN.
CREATE TABLE ig_token (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  seed TEXT NOT NULL,           -- Fingerabdruck des Secrets: neues Secret ersetzt den gespeicherten Zugang
  token TEXT NOT NULL,
  refreshed_at INTEGER NOT NULL,
  expires_at INTEGER
);
