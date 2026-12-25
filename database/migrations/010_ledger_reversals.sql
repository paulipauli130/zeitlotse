-- Each journal entry can be reversed only once. The index also serves the foreign key when an
-- account is deleted.
CREATE UNIQUE INDEX IF NOT EXISTS ledger_entries_reverses_entry_unique
  ON ledger_entries(reverses_entry_id) WHERE reverses_entry_id IS NOT NULL;
