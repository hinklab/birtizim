-- IMPORTANT: Do NOT execute yet (User instruction)
-- BookFactory: Telegram Forum Messages Audit & Order Import Integration
-- Date: 2026-10-03

BEGIN;

-- 1. Create telegram_messages table for forum updates audit
CREATE TABLE IF NOT EXISTS telegram_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id BIGINT NOT NULL,
  thread_id INT,
  message_id BIGINT NOT NULL,
  topic TEXT CHECK (topic IN ('pdf', 'muqova', 'pechat', 'ready')),
  hashtags TEXT[],
  text TEXT,
  sender_id TEXT,
  sent_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  edited_at TIMESTAMP WITH TIME ZONE,
  import_status TEXT CHECK (import_status IN ('imported', 'client_not_found', 'parse_error')),
  CONSTRAINT telegram_messages_chat_message_key UNIQUE (chat_id, message_id)
);

-- 2. Enable RLS on telegram_messages without adding public policies (accessible strictly via service_role)
ALTER TABLE telegram_messages ENABLE ROW LEVEL SECURITY;

-- 3. Safely add source_chat_id, source_message_id, and telegram_card_no to orders table
ALTER TABLE orders 
ADD COLUMN IF NOT EXISTS source_chat_id BIGINT,
ADD COLUMN IF NOT EXISTS source_message_id BIGINT,
ADD COLUMN IF NOT EXISTS telegram_card_no TEXT;

-- 4. Add UNIQUE constraint for (source_chat_id, source_message_id) to prevent duplicate card imports
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_source_chat_message_key'
  ) THEN
    ALTER TABLE orders 
    ADD CONSTRAINT orders_source_chat_message_key UNIQUE (source_chat_id, source_message_id);
  END IF;
END $$;

COMMIT;
