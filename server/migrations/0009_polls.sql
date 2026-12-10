-- Freundinnen-Abstimmung „Welches Outfit?“ und Einladungsbonus (ausgeschaltet bis POLLS_ENABLED).

-- Abstimmung: Optionen als JSON (Titel, Teil-IDs nur für die Erstellerin, Bild-Positionen).
-- Bilder liegen in R2 unter <konto-id>/polls/<id>/<n>. Nach Ablauf: Bilder und Stimmen weg,
-- Endstand in counts, Zeile bleibt für die Erstellerin noch eine Weile (POLL.keepResultsDays).
CREATE TABLE polls (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  question TEXT NOT NULL,
  options TEXT NOT NULL,
  image_count INTEGER NOT NULL,
  counts TEXT,
  closed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX polls_user ON polls (user_id, created_at);
CREATE INDEX polls_expiry ON polls (closed, expires_at);

-- Stimmen: anonym (Hash aus Abstimmung + Cookie-Kennung bzw. Netz), gehashte IP nur gegen Massenklicks.
CREATE TABLE poll_votes (
  poll_id TEXT NOT NULL,
  voter_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  option INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (poll_id, voter_hash)
);
CREATE INDEX poll_votes_ip ON poll_votes (poll_id, ip_hash);

-- Einladungscode je Konto.
CREATE TABLE referral_codes (
  user_id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

-- Eingelöste Einladungen; credited_at = Bonus gutgeschrieben (Eingeladene hat genug eigene Teile).
CREATE TABLE referrals (
  invitee_id TEXT PRIMARY KEY,
  inviter_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  credited_at INTEGER
);
CREATE INDEX referrals_inviter ON referrals (inviter_id);

-- Geräte, auf denen schon ein Code eingelöst wurde (nur Hash; bleibt bei Kontolöschung wie trial_devices).
CREATE TABLE referral_devices (
  hash TEXT PRIMARY KEY,
  at INTEGER NOT NULL
);
