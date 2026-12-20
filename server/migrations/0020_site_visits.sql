-- Besucherzählung der Landingpage tuckly.de (site/worker.ts), ohne Cookies und ohne IP-Adresse.
-- Eine Zeile je Seitenaufruf eines Menschen (Bots werden ausgefiltert). „visitor“ ist ein gekürzter Hash aus
-- IP + Browserkennung + Tag + Geheimnis: zählt Besucher je Tag, lässt sich aber nicht über Tage verfolgen
-- und nicht auf eine Person zurückführen. Zeilen älter als 14 Monate löscht der Worker selbst.
CREATE TABLE site_visits (
  ts INTEGER NOT NULL,
  day TEXT NOT NULL,          -- JJJJ-MM-TT (Berliner Zeit)
  hour INTEGER,               -- Stunde 0–23 (Berliner Zeit)
  visitor TEXT NOT NULL,
  path TEXT NOT NULL,
  source TEXT NOT NULL,       -- google, bing, instagram, tiktok, … , direkt, intern, andere
  ref_host TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  country TEXT,
  region TEXT,
  city TEXT,
  device TEXT,                -- handy, tablet, computer
  os TEXT,
  browser TEXT,
  lang TEXT
);
CREATE INDEX site_visits_day ON site_visits (day);
CREATE INDEX site_visits_visitor ON site_visits (visitor, day);

-- Zufälliger Schlüssel je Tag für den Besucher-Hash; alte Tage löscht der Worker, damit sich Hashes nie mehr nachrechnen lassen.
CREATE TABLE site_salt (
  day TEXT PRIMARY KEY,
  salt TEXT NOT NULL
);

-- Herkunft der Wartelisten-Eintragungen: derselbe Tages-Hash wie in site_visits.
ALTER TABLE waitlist ADD COLUMN visitor TEXT;
