-- Paid days off and days taken from the flextime account join the existing absence types.
ALTER TABLE absences DROP CONSTRAINT IF EXISTS absences_absence_type_check;
ALTER TABLE absences ADD CONSTRAINT absences_absence_type_check
  CHECK (absence_type IN ('vacation', 'sickness', 'public_holiday', 'day_off', 'flex_day'));

-- Optional details printed on the PDF time sheet.
ALTER TABLE app_users
  ADD COLUMN IF NOT EXISTS employer text,
  ADD COLUMN IF NOT EXISTS personnel_number text,
  ADD COLUMN IF NOT EXISTS time_card_number text;
