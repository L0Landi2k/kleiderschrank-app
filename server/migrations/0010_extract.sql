-- Teile aus Gruppenfotos: Herauslösen per Bild-KI je Teil (Obergrenze PER_ITEM_CAPS.extracts).
ALTER TABLE garments ADD COLUMN extracts INTEGER NOT NULL DEFAULT 0;
