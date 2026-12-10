-- Add Better Auth fields while preserving existing work-time data.
ALTER TABLE app_users
  ADD COLUMN IF NOT EXISTS name text NOT NULL DEFAULT 'Zeitlotse Benutzer',
  ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS image text,
  ADD COLUMN IF NOT EXISTS two_factor_enabled boolean NOT NULL DEFAULT false;

-- Zeitlotse is a personal time tracker: exactly one owner account is permitted.
CREATE UNIQUE INDEX IF NOT EXISTS app_users_single_owner_idx ON app_users ((true));

CREATE TABLE IF NOT EXISTS "session" (
  id text PRIMARY KEY, expires_at timestamptz NOT NULL, token text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  ip_address text, user_agent text,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS session_user_id_idx ON "session"(user_id);

CREATE TABLE IF NOT EXISTS "account" (
  id text PRIMARY KEY, account_id text NOT NULL, provider_id text NOT NULL,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  access_token text, refresh_token text, id_token text,
  access_token_expires_at timestamptz, refresh_token_expires_at timestamptz,
  scope text, password text, created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (provider_id, account_id)
);
CREATE INDEX IF NOT EXISTS account_user_id_idx ON "account"(user_id);

CREATE TABLE IF NOT EXISTS verification (
  id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL,
  expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS verification_identifier_idx ON verification(identifier);

CREATE TABLE IF NOT EXISTS two_factor (
  id text PRIMARY KEY, user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  secret text NOT NULL, backup_codes text NOT NULL, verified boolean NOT NULL DEFAULT false,
  failed_verification_count integer NOT NULL DEFAULT 0, locked_until timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS two_factor_user_id_idx ON two_factor(user_id);

CREATE TABLE IF NOT EXISTS passkey (
  id text PRIMARY KEY, name text, public_key text NOT NULL,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  credential_id text NOT NULL UNIQUE, counter integer NOT NULL DEFAULT 0,
  device_type text NOT NULL, backed_up boolean NOT NULL DEFAULT false,
  transports text, created_at timestamptz DEFAULT now(), aaguid text
);
CREATE INDEX IF NOT EXISTS passkey_user_id_idx ON passkey(user_id);

CREATE TABLE IF NOT EXISTS api_idempotency (
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  idempotency_key uuid NOT NULL, operation text NOT NULL, response jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS api_idempotency_created_idx ON api_idempotency(created_at);

-- Closed ledger rows are append-only. Corrections must be represented by reversal entries.
CREATE OR REPLACE FUNCTION zeitlotse_prevent_ledger_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ledger_entries are immutable; append a correction or reversal instead';
END;
$$;
DROP TRIGGER IF EXISTS ledger_entries_immutable ON ledger_entries;
CREATE TRIGGER ledger_entries_immutable
BEFORE UPDATE OR DELETE ON ledger_entries
FOR EACH ROW EXECUTE FUNCTION zeitlotse_prevent_ledger_mutation();
