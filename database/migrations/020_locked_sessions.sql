-- A login that runs at the same moment as the lock of its account must not leave a session behind.
-- The row lock makes both wait for each other: either the session is refused here, or the
-- administrator's transaction already sees it and deletes it.
CREATE OR REPLACE FUNCTION refuse_locked_session() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE locked timestamptz;
BEGIN
  SELECT locked_at INTO locked FROM app_users WHERE id = NEW.user_id FOR SHARE;
  IF locked IS NOT NULL THEN RAISE EXCEPTION 'account is locked'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS session_refuse_locked ON "session";
CREATE TRIGGER session_refuse_locked BEFORE INSERT ON "session" FOR EACH ROW EXECUTE FUNCTION refuse_locked_session();
