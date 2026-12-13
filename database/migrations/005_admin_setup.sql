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

