-- Haushalt: Partner verknüpfen (später auch Kinderprofile). Regeln in src/domain/household.ts.

CREATE TABLE households (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Ein Konto gehört höchstens einem Haushalt an. Freigaben entscheidet jede Person selbst.
-- Geteilter Schrank: Stand und Bilder in R2 unter <konto-id>/share/…, hier nur der Stand (ETag, Zeit, Zahl der Teile).
CREATE TABLE household_members (
  user_id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL,
  name TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  share_wardrobe INTEGER NOT NULL DEFAULT 1,
  allow_suggest INTEGER NOT NULL DEFAULT 1,
  share_model INTEGER NOT NULL DEFAULT 0,
  wardrobe_etag TEXT,
  wardrobe_at INTEGER,
  wardrobe_count INTEGER
);
CREATE INDEX household_members_household ON household_members (household_id);

-- Einladung: nur der Hash des Codes, einmal gültig, läuft ab.
CREATE TABLE household_invites (
  code_hash TEXT PRIMARY KEY,
  household_id TEXT NOT NULL,
  created_by TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX household_invites_household ON household_invites (household_id);

-- Größe je Datei des geteilten Schranks (Obergrenze je Konto).
CREATE TABLE share_files (
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  PRIMARY KEY (user_id, name)
);

-- Outfit-Vorschläge zwischen den beiden (Teil-IDs der Empfängerin, optional Bilder des passenden Outfits des Absenders).
CREATE TABLE partner_suggestions (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL,
  from_user TEXT NOT NULL,
  to_user TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  garment_ids TEXT NOT NULL,
  with_files TEXT NOT NULL DEFAULT '[]',
  note TEXT,
  status TEXT NOT NULL DEFAULT 'new'
);
CREATE INDEX partner_suggestions_to ON partner_suggestions (to_user, created_at);
CREATE INDEX partner_suggestions_from ON partner_suggestions (from_user, created_at);
