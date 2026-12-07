-- Run this in Supabase SQL Editor to allow anon/authenticated users to read/write agency_settings

-- Enable RLS
ALTER TABLE agency_settings ENABLE ROW LEVEL SECURITY;

-- Allow anyone (anon + authenticated) to SELECT
CREATE POLICY "allow_read_agency_settings"
  ON agency_settings
  FOR SELECT
  USING (true);

-- Allow authenticated users to UPDATE/INSERT
CREATE POLICY "allow_write_agency_settings"
  ON agency_settings
  FOR ALL
  USING (true)
  WITH CHECK (true);
