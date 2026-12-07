-- Migration: Create client_hashtag_aliases table for manual Telegram card import resolution
CREATE TABLE IF NOT EXISTS client_hashtag_aliases (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  hashtag TEXT NOT NULL UNIQUE,
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Plain unique index on hashtag column (normalized to '#' + trim + lowercase in code)
CREATE UNIQUE INDEX IF NOT EXISTS client_hashtag_aliases_hashtag_key ON client_hashtag_aliases (hashtag);

-- Enable Row Level Security (service_role only access)
ALTER TABLE client_hashtag_aliases ENABLE ROW LEVEL SECURITY;
