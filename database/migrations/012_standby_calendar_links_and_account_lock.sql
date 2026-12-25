-- Standby (on-call) duty exists next to work, vacation or school on the same day. The hours are
-- documentation; only credit_minutes counts towards the day.
CREATE TABLE IF NOT EXISTS standby_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  local_date date NOT NULL,
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 1 AND 1440),
  credit_minutes integer NOT NULL DEFAULT 0,
  description text,
  idempotency_key uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (credit_minutes BETWEEN 0 AND duration_minutes),
  UNIQUE (user_id, local_date),
  UNIQUE (user_id, idempotency_key)
);

-- Addresses of iCal calendars often contain a secret token, so they are stored encrypted.
CREATE TABLE IF NOT EXISTS calendar_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  name text NOT NULL,
  encrypted_url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

-- A locked account cannot sign in; its data stays untouched.
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS locked_at timestamptz;
