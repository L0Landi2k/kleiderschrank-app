-- Marktplatz (ausgeschaltet, bis MARKET_ENABLED gesetzt ist). Beträge in Cent, Zeiten in ms.

-- Inserate. Fotos in R2 unter market/<id>/<n> (0 = Shop-Foto, 1… = echte Fotos).
CREATE TABLE listings (
  id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL,
  garment_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  -- draft | active | reserved | sold | removed
  status TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL,
  shipping_cents INTEGER NOT NULL,
  -- Merkmale aus der Erkennung (Kategorie, Farben, Stil-Tags, Größe, Marke, Zustand, Passform) als JSON
  traits TEXT NOT NULL,
  photo_count INTEGER NOT NULL DEFAULT 0,
  has_cover INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX listings_status ON listings (status, created_at);
CREATE INDEX listings_seller ON listings (seller_id, status);

-- Bestellungen mit Treuhand-Status (siehe src/domain/market.ts).
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  buyer_id TEXT NOT NULL,
  seller_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL,
  status_at INTEGER NOT NULL,
  price_cents INTEGER NOT NULL,
  shipping_cents INTEGER NOT NULL,
  discount_percent INTEGER NOT NULL DEFAULT 0,
  checkout_id TEXT,
  payment_intent TEXT,
  tracking TEXT,
  return_tracking TEXT,
  transfer_id TEXT,
  refunded_cents INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX orders_status ON orders (status, status_at);
CREATE INDEX orders_buyer ON orders (buyer_id, created_at);
CREATE INDEX orders_seller ON orders (seller_id, created_at);
CREATE UNIQUE INDEX orders_checkout ON orders (checkout_id);

-- Verlauf je Bestellung (für Support und Nachweis).
CREATE TABLE order_events (
  order_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  actor TEXT NOT NULL,
  event TEXT NOT NULL,
  detail TEXT
);
CREATE INDEX order_events_order ON order_events (order_id, at);

-- Reklamationen. Fotos in R2 unter market/claims/<order_id>/<n>.
CREATE TABLE claims (
  order_id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  reason TEXT NOT NULL,
  text TEXT NOT NULL,
  photo_count INTEGER NOT NULL DEFAULT 0,
  seller_note TEXT,
  -- open | valid | rejected
  decision TEXT NOT NULL DEFAULT 'open',
  decided_at INTEGER,
  decided_by TEXT
);

CREATE TABLE order_messages (
  order_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  sender_id TEXT NOT NULL,
  text TEXT NOT NULL
);
CREATE INDEX order_messages_order ON order_messages (order_id, at);

-- Verkäuferkonto beim Zahlungsdienst und Vertrauenswerte.
CREATE TABLE market_sellers (
  user_id TEXT PRIMARY KEY,
  stripe_account TEXT UNIQUE,
  payouts_enabled INTEGER NOT NULL DEFAULT 0,
  completed_sales INTEGER NOT NULL DEFAULT 0,
  lost_claims INTEGER NOT NULL DEFAULT 0,
  failed_claims INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- Verwarnungen und Sperren, immer mit Begründung (DSA).
CREATE TABLE sanctions (
  user_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  -- warning | ban
  kind TEXT NOT NULL,
  reason TEXT NOT NULL
);
CREATE INDEX sanctions_user ON sanctions (user_id);

-- Merkmale gesperrter Personen (Geräte-Hash, Zahlungskonto): kein neues Konto am Marktplatz.
CREATE TABLE market_bans (
  key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  at INTEGER NOT NULL
);

CREATE TABLE ratings (
  order_id TEXT NOT NULL,
  rater_id TEXT NOT NULL,
  ratee_id TEXT NOT NULL,
  stars INTEGER NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL,
  PRIMARY KEY (order_id, rater_id)
);
CREATE INDEX ratings_ratee ON ratings (ratee_id);
