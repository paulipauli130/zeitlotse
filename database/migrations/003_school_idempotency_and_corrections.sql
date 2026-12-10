-- Idempotency for independently materialized school days and auditability for corrections.
ALTER TABLE school_days ADD COLUMN IF NOT EXISTS idempotency_key uuid;
UPDATE school_days SET idempotency_key = gen_random_uuid() WHERE idempotency_key IS NULL;
ALTER TABLE school_days ALTER COLUMN idempotency_key SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS school_days_user_idempotency_unique ON school_days(user_id, idempotency_key);

ALTER TABLE ledger_entries ADD COLUMN IF NOT EXISTS reason text;

-- Guard against accidental overlapping work schedules at the API boundary.
CREATE INDEX IF NOT EXISTS absences_user_confirmed_range_idx ON absences(user_id, starts_on, ends_on) WHERE status = 'confirmed';
CREATE INDEX IF NOT EXISTS school_days_user_local_date_idx ON school_days(user_id, local_date);
