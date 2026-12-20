-- Freiwillige E-Mail für Neuigkeiten und Rückhol-Angebote (server/src/marketing.ts).
-- Nur mit ausdrücklicher Einwilligung und bestätigtem Double-Opt-in; Widerruf löscht die Zeile.
CREATE TABLE marketing_mail (
  user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  -- Sprache der Mails (App-Sprache beim Eintragen).
  lang TEXT NOT NULL,
  -- pending = Bestätigung offen, confirmed = Double-Opt-in bestätigt.
  status TEXT NOT NULL,
  -- SHA-256 des Bestätigungs-Tokens (nur solange pending).
  token_hash TEXT UNIQUE,
  created_at INTEGER NOT NULL,
  -- Kennung des Einwilligungstexts, dem zugestimmt wurde (Nachweis).
  consent_text TEXT NOT NULL,
  confirmed_at INTEGER,
  -- IP-Adresse beim Bestätigen (Nachweis der Einwilligung, wie bei Brevo üblich).
  confirm_ip TEXT,
  -- Letzte Nutzung der App (nur für eingetragene Konten, für „lange nicht geöffnet“).
  last_seen_at INTEGER NOT NULL,
  last_mail_at INTEGER,
  last_mail_kind TEXT,
  mails_sent INTEGER NOT NULL DEFAULT 0,
  -- Bestätigungsmails heute (Schutz vor Missbrauch) und ihr Tag (JJJJ-MM-TT).
  confirm_sends INTEGER NOT NULL DEFAULT 0,
  confirm_day TEXT
);
CREATE INDEX marketing_mail_email ON marketing_mail (email);
CREATE INDEX marketing_mail_status ON marketing_mail (status, last_mail_at);
