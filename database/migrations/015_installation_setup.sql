-- The administrator of a new installation is guided through its settings once. Running installations are not interrupted.
INSERT INTO app_settings (key, value)
SELECT 'setup_completed', 'true' WHERE EXISTS (SELECT 1 FROM app_users)
ON CONFLICT (key) DO NOTHING;
