ALTER TABLE ledger_entries ALTER COLUMN workday_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS ledger_entries_user_workday_idx ON ledger_entries(user_id, workday_id);
