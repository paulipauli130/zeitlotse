-- How durations are shown: 'clock' is 7:30, 'decimal' is 7,50. Stored values stay integer minutes.
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS time_format text NOT NULL DEFAULT 'clock' CHECK (time_format IN ('clock', 'decimal'));
