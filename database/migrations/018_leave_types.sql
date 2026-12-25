-- Release from work, paid (credits the target) or unpaid (the target does not apply).
ALTER TABLE absences DROP CONSTRAINT IF EXISTS absences_absence_type_check;
ALTER TABLE absences ADD CONSTRAINT absences_absence_type_check
  CHECK (absence_type IN ('vacation', 'sickness', 'public_holiday', 'day_off', 'flex_day', 'leave_paid', 'leave_unpaid'));
