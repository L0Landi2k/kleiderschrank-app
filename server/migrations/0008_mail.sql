-- Bestellbestätigung per Mail weiterleiten → Teile.

-- Persönliche Adresse je Konto (schrank-xxxxxxxx@MAIL_DOMAIN). Neu erzeugen ersetzt die alte.
CREATE TABLE mail_aliases (
  alias_hash TEXT PRIMARY KEY,
  alias TEXT NOT NULL,
  user_id TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

-- Zuletzt empfangene Mails (ohne Inhalt), höchstens 20 je Konto. code = Gmail-Bestätigungscode.
CREATE TABLE mail_log (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  status TEXT NOT NULL,
  items INTEGER NOT NULL DEFAULT 0,
  skipped INTEGER NOT NULL DEFAULT 0,
  shop TEXT,
  code TEXT
);
CREATE INDEX mail_log_user ON mail_log (user_id, at);

-- Eingang: Herkunft (ext = Browser-Erweiterung, mail = Bestellmail) und Mail, aus der ein Teil stammt.
ALTER TABLE shop_inbox ADD COLUMN source TEXT NOT NULL DEFAULT 'ext';
ALTER TABLE shop_inbox ADD COLUMN batch TEXT;
