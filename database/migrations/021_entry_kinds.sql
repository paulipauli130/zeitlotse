-- Which kinds of entries the calendar offers to this account. Null: all, also ones added later.
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS entry_kinds text[] CHECK (cardinality(entry_kinds) > 0);
