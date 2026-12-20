-- Zusatzkäufe (Anproben-Paket, Modell-Wechsel, Abo verschenken) und automatische Freischaltung (Marktplatz).
-- Regeln in src/domain/extras.ts und src/domain/rollout.ts, Ablauf in server/src/extras.ts und server/src/rollout.ts.

-- Letzter Kontakt der App (höchstens alle 6 Std. aktualisiert) für „aktive Konten der letzten 30 Tage“.
ALTER TABLE users ADD COLUMN last_seen_at INTEGER;
-- Aussortierte, noch nicht verkaufte Teile laut App (für die Marktplatz-Schwelle).
ALTER TABLE users ADD COLUMN for_sale INTEGER NOT NULL DEFAULT 0;
CREATE INDEX users_last_seen ON users (last_seen_at);

-- Jeder Einmalkauf genau einmal (RevenueCat-Ereignis-ID bzw. Transaktions-ID).
CREATE TABLE extra_purchases (
  event_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  net_usd REAL NOT NULL DEFAULT 0,
  at INTEGER NOT NULL
);
CREATE INDEX extra_purchases_user ON extra_purchases (user_id);

-- Gutscheine für verschenkte Abos. Der Code steht im Klartext, damit die Käuferin ihn später wieder ansehen kann
-- (wert ist er nur bis zum Einlösen). Bei Erstattung wird ein offener Gutschein ungültig (revoked_at).
CREATE TABLE gift_codes (
  code TEXT PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  buyer_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  plan TEXT NOT NULL,
  months INTEGER NOT NULL,
  net_usd REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  redeemed_by TEXT,
  redeemed_at INTEGER,
  revoked_at INTEGER
);
CREATE INDEX gift_codes_buyer ON gift_codes (buyer_id);

-- Tageswerte für die automatische Freischaltung (ein Eintrag je Tag, UTC).
CREATE TABLE rollout_metrics (
  day TEXT PRIMARY KEY,
  mau INTEGER NOT NULL,
  for_sale INTEGER NOT NULL,
  at INTEGER NOT NULL
);

-- Zur Laufzeit eingeschaltete Funktionen (ohne Deploy). notified_at: Nachricht an den Betreiber verschickt.
CREATE TABLE rollout_state (
  feature TEXT PRIMARY KEY,
  enabled_at INTEGER,
  notified_at INTEGER,
  detail TEXT
);
