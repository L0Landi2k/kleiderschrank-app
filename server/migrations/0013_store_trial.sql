-- Gratis-Probezeit im Store (RevenueCat period_type TRIAL): Stufe ist schon aktiv, es gelten aber die kleineren
-- Probe-Kontingente (STORE_TRIAL_LIMITS), bis die erste Zahlung eingeht.
ALTER TABLE users ADD COLUMN store_trial INTEGER NOT NULL DEFAULT 0;
