-- Enable multiple independent user accounts.
-- All existing work records already carry user_id and use user-scoped uniqueness.
DROP INDEX IF EXISTS app_users_single_owner_idx;

-- A school-day template must belong to the same user as the school day referencing it.
CREATE OR REPLACE FUNCTION zeitlotse_check_school_template_owner()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.template_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM school_day_templates t
    WHERE t.id = NEW.template_id AND t.user_id = NEW.user_id
  ) THEN
    RAISE EXCEPTION 'school day template must belong to the same user'
      USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS school_days_template_owner_guard ON school_days;
CREATE TRIGGER school_days_template_owner_guard
BEFORE INSERT OR UPDATE OF template_id, user_id ON school_days
FOR EACH ROW EXECUTE FUNCTION zeitlotse_check_school_template_owner();

-- Ensure authentication and private profile data are never cached by intermediaries.
COMMENT ON TABLE app_users IS 'Personal account data. All time-tracking tables are partitioned logically by user_id; application queries must always scope by the authenticated session user.';
