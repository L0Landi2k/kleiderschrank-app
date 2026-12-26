-- Neueste Store-Fassung je Plattform und Kanal (storeReleases.ts), gemeldet vom Workflow „Store: Stand abgleichen“.
CREATE TABLE store_releases (
  platform TEXT NOT NULL,
  -- test | public
  channel TEXT NOT NULL,
  build INTEGER NOT NULL,
  version TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (platform, channel)
);
