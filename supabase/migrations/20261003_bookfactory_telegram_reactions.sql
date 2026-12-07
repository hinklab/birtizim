-- IMPORTANT: Do NOT execute yet (User instruction)
-- BookFactory: Telegram Reactions, Event Logging, Order Tracking & Linking Migration
-- Date: 2026-10-03

BEGIN;

-- 1. Add media_group_id and linked_order_id to telegram_messages table
ALTER TABLE telegram_messages
ADD COLUMN IF NOT EXISTS media_group_id TEXT,
ADD COLUMN IF NOT EXISTS linked_order_id UUID REFERENCES orders(id) ON DELETE SET NULL;

-- 2. Create telegram_reactions table (composite PK: chat_id, message_id, user_id)
CREATE TABLE IF NOT EXISTS telegram_reactions (
  chat_id BIGINT NOT NULL,
  message_id BIGINT NOT NULL,
  user_id TEXT NOT NULL,
  emojis TEXT[] DEFAULT '{}',
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (chat_id, message_id, user_id)
);

-- Enable RLS without public policies (service_role only)
ALTER TABLE telegram_reactions ENABLE ROW LEVEL SECURITY;

-- 3. Create telegram_event_log table
CREATE TABLE IF NOT EXISTS telegram_event_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  kind TEXT NOT NULL,
  chat_id BIGINT,
  message_id BIGINT,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  detail TEXT
);

-- Enable RLS without public policies (service_role only)
ALTER TABLE telegram_event_log ENABLE ROW LEVEL SECURITY;

-- 4. Add tracking, linking, and issue columns to orders table
ALTER TABLE orders
ADD COLUMN IF NOT EXISTS tracks_expected TEXT[] DEFAULT '{}',
ADD COLUMN IF NOT EXISTS tracks_done TEXT[] DEFAULT '{}',
ADD COLUMN IF NOT EXISTS link_status TEXT CHECK (link_status IN ('waiting_link', 'linked', 'link_timeout')),
ADD COLUMN IF NOT EXISTS link_requested_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS has_issue BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS issue_topic TEXT;

COMMIT;
