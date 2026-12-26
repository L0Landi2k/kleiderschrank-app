-- Shop-Partner (Affiliate) für „Was dir fehlt“, siehe server/src/partners.ts. Aus, bis PARTNERS_ENABLED oder die
-- automatische Freischaltung. Nichts davon hat Bezug zu einem Konto.
CREATE TABLE partners (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  network TEXT,
  -- Länder als ",DE,AT,"
  countries TEXT NOT NULL,
  click_param TEXT,
  try_on INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);

CREATE TABLE partner_products (
  id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,
  -- Basic aus src/domain/wardrobeGaps.ts
  gap_id TEXT NOT NULL,
  title TEXT NOT NULL,
  brand TEXT,
  price_cents INTEGER NOT NULL,
  old_price_cents INTEGER,
  currency TEXT NOT NULL,
  image_url TEXT NOT NULL,
  link_url TEXT NOT NULL,
  -- women | men | NULL = beide
  gender TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX partner_products_gap ON partner_products (gap_id, updated_at);
CREATE INDEX partner_products_partner ON partner_products (partner_id);

-- Klicks je Tag, Partner und Basic; ohne Konto, Gerät oder IP.
CREATE TABLE partner_clicks (
  day TEXT NOT NULL,
  partner_id TEXT NOT NULL,
  gap_id TEXT NOT NULL,
  clicks INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, partner_id, gap_id)
);
