ALTER TABLE ledger_entries DROP CONSTRAINT IF EXISTS ledger_entries_workday_user_fk;
ALTER TABLE ledger_entries
  ADD CONSTRAINT ledger_entries_workday_user_fk
  FOREIGN KEY (workday_id, user_id) REFERENCES workdays(id, user_id) ON DELETE CASCADE;

ALTER TABLE ledger_entries DROP CONSTRAINT IF EXISTS ledger_entries_reversal_fk;
ALTER TABLE ledger_entries
  ADD CONSTRAINT ledger_entries_reversal_fk
  FOREIGN KEY (reverses_entry_id) REFERENCES ledger_entries(id) ON DELETE CASCADE;
