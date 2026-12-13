-- Administrator bootstrap, role separation and runtime-managed configuration.
ALTER TABLE app_users
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'user'
    CHECK (role IN ('admin', 'user'));

CREATE TABLE IF NOT EXISTS installation_bootstrap (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  token_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  consumed_at timestamptz,
  consumed_by uuid REFERENCES app_users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES app_users(id) ON DELETE SET NULL
);

INSERT INTO app_settings (key, value) VALUES
  ('registration_enabled', 'false'),
  ('app_timezone', 'Europe/Berlin')
ON CONFLICT (key) DO NOTHING;

-- Existing installations keep their first account as the initial administrator.
UPDATE app_users SET role = 'admin'
WHERE id = (SELECT id FROM app_users ORDER BY created_at, id LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM app_users WHERE role = 'admin');

-- Assign the first account atomically in the transaction that creates it.
-- The advisory xact lock serializes concurrent signups. Only the matching
-- unconsumed one-time setup hash can promote an account to administrator.
CREATE OR REPLACE FUNCTION zeitlotse_assign_first_admin()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  key_hash text;
BEGIN
  PERFORM pg_advisory_xact_lock(72420261213);

  IF NOT EXISTS (SELECT 1 FROM app_users WHERE role = 'admin') THEN
    SELECT token_hash INTO key_hash
      FROM installation_bootstrap
      WHERE id = 1 AND consumed_at IS NULL
      FOR UPDATE;

    IF key_hash IS NOT NULL AND current_setting('zeitlotse.bootstrap_hash', true) = key_hash THEN
      NEW.role := 'admin';
      UPDATE installation_bootstrap
        SET consumed_at = now(), consumed_by = NEW.id
        WHERE id = 1 AND consumed_at IS NULL;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS app_users_first_admin_guard ON app_users;
CREATE TRIGGER app_users_first_admin_guard
BEFORE INSERT ON app_users
FOR EACH ROW EXECUTE FUNCTION zeitlotse_assign_first_admin();
