-- Passwords live only in account.password. The redundant copy in app_users was never updated.
UPDATE app_users SET password_hash = NULL WHERE password_hash IS NOT NULL;

-- These settings are managed in .env. app_timezone and SMTP stay editable in the admin UI.
-- Stored URL, RP-ID and origins are handled by scripts/start.mjs, which knows the current .env.

-- Migration 008 added cascading keys next to the original restrictive ones, which kept winning.
ALTER TABLE ledger_entries DROP CONSTRAINT IF EXISTS ledger_entries_workday_id_user_id_fkey;
ALTER TABLE ledger_entries DROP CONSTRAINT IF EXISTS ledger_entries_reverses_entry_id_fkey;

-- The ledger stays append-only. The only permitted removal is the cascade of a deleted account:
-- at that moment the owning app_users row no longer exists.
CREATE OR REPLACE FUNCTION zeitlotse_prevent_ledger_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM app_users WHERE id = OLD.user_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'ledger_entries are immutable; append a correction or reversal instead';
END;
$$;
