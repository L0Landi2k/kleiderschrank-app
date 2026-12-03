-- Browser-Erweiterung „An Anprobe senden“: Kopplung mit dem Konto und Eingang für gesendete Shop-Teile.

-- Kurzlebige Kopplungscodes (in der App angezeigt, in der Erweiterung eingegeben).
CREATE TABLE ext_pair_codes (
  code_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

-- Tokens gekoppelter Erweiterungen. Dürfen nur in den Eingang schreiben.
CREATE TABLE ext_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER
);
CREATE INDEX ext_tokens_user ON ext_tokens (user_id);

-- Gesendete Teile; das Bild liegt in R2 unter <konto-id>/inbox/<id>.
CREATE TABLE shop_inbox (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  product TEXT NOT NULL,
  mime_type TEXT NOT NULL
);
CREATE INDEX shop_inbox_user ON shop_inbox (user_id, created_at);
