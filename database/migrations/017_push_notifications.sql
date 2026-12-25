-- Push messages use the switches of the e-mail notifications; each device is a channel of its own.
ALTER TABLE notification_settings ADD COLUMN IF NOT EXISTS email boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  -- Address at the push service of the browser vendor. It identifies one browser on one device.
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON push_subscriptions(user_id);

-- Null stands for the e-mail. A removed device takes its messages with it.
ALTER TABLE notification_outbox ADD COLUMN IF NOT EXISTS subscription_id uuid REFERENCES push_subscriptions(id) ON DELETE CASCADE;
ALTER TABLE notification_outbox DROP CONSTRAINT IF EXISTS notification_outbox_user_id_event_local_date_key;
ALTER TABLE notification_outbox DROP CONSTRAINT IF EXISTS notification_outbox_target_key;
ALTER TABLE notification_outbox ADD CONSTRAINT notification_outbox_target_key UNIQUE NULLS NOT DISTINCT (user_id, event, local_date, subscription_id);
