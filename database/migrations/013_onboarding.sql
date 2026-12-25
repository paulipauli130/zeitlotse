-- New accounts see the setup assistant once. Accounts that exist already are not interrupted.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'app_users' AND column_name = 'onboarded_at') THEN
    ALTER TABLE app_users ADD COLUMN onboarded_at timestamptz;
    UPDATE app_users SET onboarded_at = now();
  END IF;
END;
$$;
