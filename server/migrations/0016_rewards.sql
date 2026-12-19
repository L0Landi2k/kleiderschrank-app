-- Geschenkmonate (Einladung, Partner) und Zahlungsbeginn/-ende für Jahresabo- und Rückhol-Angebote.
-- Regeln in src/domain/offers.ts, Ablauf in server/src/rewards.ts.

-- Geschenkmonat: Plus mit den kleinen Mengen der Probezeit bis zu diesem Zeitpunkt (nur ohne eigenes Abo wirksam).
ALTER TABLE users ADD COLUMN gift_until INTEGER;
ALTER TABLE users ADD COLUMN gift_kind TEXT;
-- Erste Zahlung des laufenden bezahlten Abos (für das Jahresabo-Angebot nach Monat 1 und 3).
ALTER TABLE users ADD COLUMN paid_since INTEGER;
-- Ende des letzten bezahlten Abos (für das Rückhol-Angebot).
ALTER TABLE users ADD COLUMN paid_ended_at INTEGER;

-- Eingeladene hat zum ersten Mal bezahlt (Belohnung der Einladenden genau einmal).
ALTER TABLE referrals ADD COLUMN paid_at INTEGER;

-- Jede Belohnung genau einmal je Anlass. status: applied = Geschenkmonat bzw. Abbuchung verschoben,
-- owed = Abonnentin, Store kann es nicht von selbst (Apple): von Hand oder per Werbeangebot einlösen.
CREATE TABLE rewards (
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  source_id TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  detail TEXT,
  PRIMARY KEY (user_id, kind, source_id)
);
CREATE INDEX rewards_status ON rewards (status);

-- Geschenkmonate je Gerät und Art höchstens einmal (Partner, Eingeladene), auch nach Kontolöschung.
CREATE TABLE reward_devices (
  hash TEXT NOT NULL,
  kind TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (hash, kind)
);
