-- Migration: 20261014_add_riso_printer_count.sql
-- Add riso_printer_count column to agency_settings table

ALTER TABLE agency_settings 
ADD COLUMN IF NOT EXISTS riso_printer_count integer DEFAULT 1;

COMMENT ON COLUMN agency_settings.riso_printer_count IS 'Riso (Rizograf) uskunalari soni';
