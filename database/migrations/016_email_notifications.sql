-- E-mail notifications are off until a person turns on a single event.
CREATE TABLE IF NOT EXISTS notification_settings (
  user_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  missing_day boolean NOT NULL DEFAULT false,
  -- Days before this one are not reminded of, so turning the reminder on does not bring up old gaps.
  missing_day_since date,
  open_interval boolean NOT NULL DEFAULT false,
  open_interval_minutes integer NOT NULL DEFAULT 600 CHECK (open_interval_minutes BETWEEN 60 AND 2880),
  balance boolean NOT NULL DEFAULT false,
  balance_above_minutes integer DEFAULT 1200 CHECK (balance_above_minutes BETWEEN -60000 AND 60000),
  balance_below_minutes integer DEFAULT -600 CHECK (balance_below_minutes BETWEEN -60000 AND 60000),
  -- Where the balance was at the last check; only leaving the range triggers a mail.
  balance_zone text NOT NULL DEFAULT 'inside' CHECK (balance_zone IN ('inside', 'above', 'below')),
  day_closed boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT missing_day OR missing_day_since IS NOT NULL),
  CHECK (balance_below_minutes < balance_above_minutes),
  CHECK (NOT balance OR balance_above_minutes IS NOT NULL OR balance_below_minutes IS NOT NULL)
);

-- Outbox: neither the address nor the text is stored, both are looked up when sending.
CREATE TABLE IF NOT EXISTS notification_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  event text NOT NULL CHECK (event IN ('missing_day', 'open_interval', 'balance', 'day_closed')),
  local_date date NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'cancelled')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  -- While a worker is sending, this lies in the future and serves as its lease.
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  UNIQUE (user_id, event, local_date),
  CHECK ((status = 'pending') = (finished_at IS NULL))
);
CREATE INDEX IF NOT EXISTS notification_outbox_due_idx ON notification_outbox(next_attempt_at) WHERE status = 'pending';
