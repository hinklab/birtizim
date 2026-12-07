-- ==============================================================================
-- Migration: 20261006_daily_billings.sql
-- Description: Create daily_billings table for 'Xisob kitob!' production & billing tracking
-- ==============================================================================

CREATE TABLE IF NOT EXISTS daily_billings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  date DATE NOT NULL,
  client_code VARCHAR(100),
  client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
  book_name VARCHAR(255) NOT NULL,
  quantity NUMERIC(10, 2) DEFAULT 1,
  unit_price NUMERIC(14, 2) DEFAULT 0,
  total_price NUMERIC(14, 2) DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for fast filtering and calendar queries
CREATE INDEX IF NOT EXISTS idx_daily_billings_date ON daily_billings(date);
CREATE INDEX IF NOT EXISTS idx_daily_billings_client_code ON daily_billings(client_code);
CREATE INDEX IF NOT EXISTS idx_daily_billings_client_id ON daily_billings(client_id);

-- Enable RLS
ALTER TABLE daily_billings ENABLE ROW LEVEL SECURITY;

-- Allow anon and authenticated full access (consistent with PrintFlow agency model)
CREATE POLICY "Allow public read daily_billings" ON daily_billings FOR SELECT USING (true);
CREATE POLICY "Allow public insert daily_billings" ON daily_billings FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow public update daily_billings" ON daily_billings FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Allow public delete daily_billings" ON daily_billings FOR DELETE USING (true);
