-- Initial database schema for a fresh Zeitlotse PostgreSQL volume.
-- Subsequent schema changes must use versioned migrations; do not edit an already-applied init script.

CREATE TABLE IF NOT EXISTS app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text,
  timezone text NOT NULL DEFAULT 'Europe/Berlin',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS work_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  name text NOT NULL,
  valid_from date NOT NULL,
  valid_until date,
  monday_minutes integer NOT NULL DEFAULT 0 CHECK (monday_minutes >= 0),
  tuesday_minutes integer NOT NULL DEFAULT 0 CHECK (tuesday_minutes >= 0),
  wednesday_minutes integer NOT NULL DEFAULT 0 CHECK (wednesday_minutes >= 0),
  thursday_minutes integer NOT NULL DEFAULT 0 CHECK (thursday_minutes >= 0),
  friday_minutes integer NOT NULL DEFAULT 0 CHECK (friday_minutes >= 0),
  saturday_minutes integer NOT NULL DEFAULT 0 CHECK (saturday_minutes >= 0),
  sunday_minutes integer NOT NULL DEFAULT 0 CHECK (sunday_minutes >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_until IS NULL OR valid_until > valid_from),
  UNIQUE (user_id, valid_from)
);
CREATE INDEX IF NOT EXISTS work_schedules_user_validity_idx ON work_schedules(user_id, valid_from, valid_until);

CREATE TABLE IF NOT EXISTS workdays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  local_date date NOT NULL,
  schedule_id uuid REFERENCES work_schedules(id) ON DELETE SET NULL,
  target_minutes integer NOT NULL CHECK (target_minutes >= 0),
  actual_minutes integer NOT NULL DEFAULT 0 CHECK (actual_minutes >= 0),
  balance_minutes integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'open' AND closed_at IS NULL) OR (status = 'closed' AND closed_at IS NOT NULL)),
  UNIQUE (user_id, local_date),
  UNIQUE (id, user_id)
);
CREATE INDEX IF NOT EXISTS workdays_user_date_idx ON workdays(user_id, local_date DESC);

CREATE TABLE IF NOT EXISTS time_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  workday_id uuid NOT NULL,
  entry_type text NOT NULL CHECK (entry_type IN ('work', 'break', 'school', 'vacation', 'sickness', 'public_holiday', 'correction')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('web', 'manual', 'offline_sync', 'system')),
  idempotency_key uuid NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR ends_at > starts_at),
  UNIQUE (user_id, idempotency_key),
  FOREIGN KEY (workday_id, user_id) REFERENCES workdays(id, user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS time_entries_user_start_idx ON time_entries(user_id, starts_at DESC);
CREATE INDEX IF NOT EXISTS time_entries_workday_idx ON time_entries(workday_id, starts_at);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_work_interval_per_user ON time_entries(user_id) WHERE entry_type = 'work' AND ends_at IS NULL;

CREATE TABLE IF NOT EXISTS absences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  absence_type text NOT NULL CHECK (absence_type IN ('vacation', 'sickness', 'public_holiday')),
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  partial_credit_minutes integer CHECK (partial_credit_minutes IS NULL OR partial_credit_minutes >= 0),
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('planned', 'confirmed', 'cancelled')),
  idempotency_key uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on >= starts_on),
  UNIQUE (user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS absences_user_dates_idx ON absences(user_id, starts_on, ends_on);

CREATE TABLE IF NOT EXISTS school_day_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  valid_from date NOT NULL,
  valid_until date,
  credit_minutes integer NOT NULL DEFAULT 480 CHECK (credit_minutes >= 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_until IS NULL OR valid_until > valid_from)
);
CREATE INDEX IF NOT EXISTS school_day_templates_user_validity_idx ON school_day_templates(user_id, valid_from, valid_until);

CREATE TABLE IF NOT EXISTS school_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  local_date date NOT NULL,
  status text NOT NULL CHECK (status IN ('scheduled', 'attended', 'cancelled')),
  credit_minutes integer NOT NULL DEFAULT 480 CHECK (credit_minutes >= 0),
  template_id uuid REFERENCES school_day_templates(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, local_date),
  CHECK (status <> 'cancelled' OR credit_minutes = 0)
);

CREATE TABLE IF NOT EXISTS ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  workday_id uuid NOT NULL,
  entry_type text NOT NULL CHECK (entry_type IN ('daily_balance', 'absence_credit', 'manual_adjustment', 'reversal')),
  amount_minutes integer NOT NULL,
  source_key text NOT NULL,
  reverses_entry_id uuid REFERENCES ledger_entries(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, source_key),
  FOREIGN KEY (workday_id, user_id) REFERENCES workdays(id, user_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS ledger_entries_user_created_idx ON ledger_entries(user_id, created_at);

CREATE TABLE IF NOT EXISTS audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  reason text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_events_user_created_idx ON audit_events(user_id, created_at DESC);
