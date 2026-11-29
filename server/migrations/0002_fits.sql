-- Anpassungen ans Studio-Modell je Teil (Obergrenze PER_ITEM_CAPS.fits).
ALTER TABLE garments ADD COLUMN fits INTEGER NOT NULL DEFAULT 0;
