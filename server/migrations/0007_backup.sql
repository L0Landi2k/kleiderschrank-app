-- Cloud-Sicherung: Größe jeder Datei je Konto (für das Speicherlimit je Abo-Stufe).
-- Die Dateien selbst liegen in R2 unter <konto-id>/files/<name>.
CREATE TABLE backup_files (
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  PRIMARY KEY (user_id, name)
);
