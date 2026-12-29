CREATE TABLE IF NOT EXISTS wa_conversations (
  restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
  phone_number_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  state TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (restaurant_id, phone_number_id, customer_id)
);
CREATE TABLE IF NOT EXISTS wa_inbox (
  phone_number_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('processing','replied','failed','quota','ignored')),
  received_at INTEGER NOT NULL,
  PRIMARY KEY (phone_number_id, message_id)
);
CREATE INDEX IF NOT EXISTS wa_inbox_recent ON wa_inbox(phone_number_id, received_at DESC);
CREATE TABLE IF NOT EXISTS wa_locks (
  phone_number_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  token TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (phone_number_id,customer_id)
);
CREATE TABLE IF NOT EXISTS wa_usage (
  phone_number_id TEXT NOT NULL,
  month TEXT NOT NULL,
  reserved INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (phone_number_id,month)
);
