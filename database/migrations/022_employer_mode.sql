-- Employer mode. An account without employer_from is private: nobody else sees or changes anything in it.
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS employer_from date;
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS employer_informed_at timestamptz;
-- Set while an existing account is asked to join.
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS employer_requested_at timestamptz;
-- Set until the person has seen that the password was reset.
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS password_reset_at timestamptz;

CREATE TABLE IF NOT EXISTS account_invitations (
  user_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL
);

-- Texts written before the account was assigned stay with the person.
ALTER TABLE absences ADD COLUMN IF NOT EXISTS description_private boolean NOT NULL DEFAULT false;
ALTER TABLE standby_days ADD COLUMN IF NOT EXISTS description_private boolean NOT NULL DEFAULT false;

-- Finds who entered a record without reading the whole log of the account.
CREATE INDEX IF NOT EXISTS audit_events_user_entity_idx ON audit_events(user_id, entity_id) WHERE entity_id IS NOT NULL;
