-- BookFactory: Add 'ignored' status to telegram_messages.import_status
-- Date: 2026-10-06

BEGIN;

DO $$
BEGIN
  -- Drop old check constraint if it exists
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'telegram_messages_import_status_check'
  ) THEN
    ALTER TABLE telegram_messages DROP CONSTRAINT telegram_messages_import_status_check;
  END IF;

  -- Add updated constraint allowing 'ignored'
  ALTER TABLE telegram_messages
  ADD CONSTRAINT telegram_messages_import_status_check
  CHECK (import_status IN ('imported', 'client_not_found', 'parse_error', 'ignored'));
END $$;

COMMIT;
