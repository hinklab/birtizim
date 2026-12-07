-- Migration 3: Add linked_at timestamp to orders for precise 15-minute post-link track window tracking
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS linked_at timestamptz DEFAULT NULL;
