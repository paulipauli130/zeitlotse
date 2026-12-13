-- Persist the selected German federal state and a human-readable label for imported public holidays.
ALTER TABLE app_users
  ADD COLUMN IF NOT EXISTS federal_state text
    CHECK (federal_state IS NULL OR federal_state IN ('BW','BY','BE','BB','HB','HH','HE','MV','NI','NW','RP','SL','SN','ST','SH','TH'));

ALTER TABLE absences
  ADD COLUMN IF NOT EXISTS description text;
