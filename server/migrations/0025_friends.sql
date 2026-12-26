-- Freunde, Gruppen und Outfit-Fragen (ausgeschaltet bis FRIENDS_ENABLED). Regeln in src/domain/friends.ts.

-- Name, unter dem Freunde jemanden sehen (erst beim ersten Senden/Verbinden angelegt), und zugestimmte Teilen-Regeln.
CREATE TABLE friend_profiles (
  user_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  rules INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  -- 1 = nach Prüfung einer Meldung fürs Teilen gesperrt
  banned INTEGER NOT NULL DEFAULT 0
);

-- Freundschaft: je Richtung eine Zeile.
CREATE TABLE friendships (
  user_id TEXT NOT NULL,
  friend_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, friend_id)
);
CREATE INDEX friendships_friend ON friendships (friend_id);

-- Einladung: nur der Hash des Codes, für eine Person, läuft ab.
CREATE TABLE friend_invites (
  code_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX friend_invites_user ON friend_invites (user_id);

-- Anfrage an jemanden aus einer gemeinsamen Gruppe.
CREATE TABLE friend_requests (
  from_user TEXT NOT NULL,
  to_user TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (from_user, to_user)
);
CREATE INDEX friend_requests_to ON friend_requests (to_user);

CREATE TABLE friend_blocks (
  user_id TEXT NOT NULL,
  blocked_id TEXT NOT NULL,
  -- Name beim Blockieren (für die Liste zum Aufheben)
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, blocked_id)
);
CREATE INDEX friend_blocks_blocked ON friend_blocks (blocked_id);

CREATE TABLE friend_groups (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- joined_at NULL = eingeladen, hat noch nicht zugestimmt.
CREATE TABLE friend_group_members (
  group_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  invited_by TEXT,
  created_at INTEGER NOT NULL,
  joined_at INTEGER,
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX friend_group_members_user ON friend_group_members (user_id);

-- Frage: Outfits als JSON (Teile, Bildpositionen). Bilder in R2 unter <konto-id>/asks/<id>/<n>, Adresse nur mit image_key.
CREATE TABLE asks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  question TEXT NOT NULL,
  view TEXT NOT NULL,
  aspect REAL NOT NULL,
  options TEXT NOT NULL,
  image_count INTEGER NOT NULL,
  image_key TEXT NOT NULL UNIQUE,
  link_id TEXT UNIQUE,
  -- same = trägt das Outfit, changed = mit einem Tausch
  worn TEXT,
  -- Zuletzt angesehen (für „neue Antworten“)
  owner_seen_at INTEGER NOT NULL,
  -- 1 = nach mehreren Meldungen verborgen, bis geprüft; 2 = geprüft und in Ordnung
  held INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX asks_user ON asks (user_id, created_at);
CREATE INDEX asks_expiry ON asks (expires_at);

-- An wen: Personen direkt oder Gruppen (Mitglieder gelten zum Zeitpunkt des Lesens).
CREATE TABLE ask_recipients (
  ask_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY (ask_id, user_id)
);
CREATE INDEX ask_recipients_user ON ask_recipients (user_id);
CREATE TABLE ask_groups (
  ask_id TEXT NOT NULL,
  group_id TEXT NOT NULL,
  PRIMARY KEY (ask_id, group_id)
);
CREATE INDEX ask_groups_group ON ask_groups (group_id);

-- Gesehen/ausgeblendet je Empfängerin.
CREATE TABLE ask_views (
  ask_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  seen_at INTEGER,
  hidden INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ask_id, user_id)
);

-- Antworten: voter = Konto-ID oder Hash des Browser-Cookies (Link). ip_hash nur bei Link-Antworten gegen Massenklicks.
CREATE TABLE ask_answers (
  id TEXT PRIMARY KEY,
  ask_id TEXT NOT NULL,
  voter TEXT NOT NULL,
  user_id TEXT,
  name TEXT,
  ip_hash TEXT,
  answer TEXT NOT NULL,
  at INTEGER NOT NULL,
  UNIQUE (ask_id, voter)
);
CREATE INDEX ask_answers_user ON ask_answers (user_id);

-- Meldungen (Frage oder Antwort). Textauszug bleibt für die Prüfung, wird 90 Tage nach Eingang gelöscht.
CREATE TABLE ask_reports (
  id TEXT PRIMARY KEY,
  ask_id TEXT NOT NULL,
  answer_id TEXT NOT NULL DEFAULT '',
  reported_user TEXT,
  reporter TEXT NOT NULL,
  reason TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  handled_at INTEGER,
  UNIQUE (ask_id, reporter, answer_id)
);
CREATE INDEX ask_reports_open ON ask_reports (handled_at, created_at);

-- Adressen für Push-Nachrichten (nur nach Erlaubnis auf dem Handy).
CREATE TABLE push_tokens (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  lang TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX push_tokens_user ON push_tokens (user_id);
