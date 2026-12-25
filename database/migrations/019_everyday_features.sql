-- Vacation entitlement. A year without a row takes over the days of the last one and what is left of it.
CREATE TABLE IF NOT EXISTS vacation_entitlements (
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  year smallint NOT NULL CHECK (year BETWEEN 2000 AND 2200),
  days numeric(4,1) NOT NULL CHECK (days BETWEEN 0 AND 366),
  -- Null: the rest of the previous year is carried over automatically.
  carried_days numeric(4,1) CHECK (carried_days BETWEEN -366 AND 366),
  PRIMARY KEY (user_id, year)
);

ALTER TABLE absences ADD COLUMN IF NOT EXISTS half_day boolean NOT NULL DEFAULT false;
ALTER TABLE absences DROP CONSTRAINT IF EXISTS absences_half_day_check;
ALTER TABLE absences ADD CONSTRAINT absences_half_day_check
  CHECK (NOT half_day OR (absence_type = 'vacation' AND starts_on = ends_on AND partial_credit_minutes IS NULL));

CREATE TABLE IF NOT EXISTS day_notes (
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  local_date date NOT NULL,
  note text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 200),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, local_date)
);

ALTER TABLE app_users ADD COLUMN IF NOT EXISTS labour_hints boolean NOT NULL DEFAULT true;
-- Stricter rules apply to days before this one, the 18th birthday. Empty for adults.
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS minor_until date;

ALTER TABLE notification_settings ADD COLUMN IF NOT EXISTS target_reached boolean NOT NULL DEFAULT false;
ALTER TABLE notification_outbox DROP CONSTRAINT IF EXISTS notification_outbox_event_check;
ALTER TABLE notification_outbox ADD CONSTRAINT notification_outbox_event_check
  CHECK (event IN ('missing_day', 'open_interval', 'balance', 'day_closed', 'target_reached'));
