-- Familie: gebuchte Kinderprofile am zahlenden Konto, Kinderprofile als ein Dokument je Haushalt
-- (bzw. je Konto ohne Haushalt: scope = 'u:<konto-id>'). Regeln in src/domain/children.ts.

ALTER TABLE users ADD COLUMN family_children INTEGER NOT NULL DEFAULT 1;

CREATE TABLE family_docs (
  scope TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  rev INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT
);
