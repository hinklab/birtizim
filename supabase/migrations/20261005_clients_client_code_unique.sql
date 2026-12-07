-- Migration: Add unique index for client_code (case-insensitive)
CREATE UNIQUE INDEX IF NOT EXISTS clients_client_code_lower_key ON clients (lower(client_code)) WHERE client_code IS NOT NULL AND client_code <> '';
