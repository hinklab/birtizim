#!/usr/bin/env bash
# birtizim bazasi uchun yagona SQL faylini yig'adi (yangi, bo'sh Supabase loyihasiga bir marta qo'yiladi).
#   bash supabase/birtizim/build.sh > all.sql
# BookFactory migratsiyalaridan farqi:
#   - schema.sql dagi namuna xodim va mijozlar olinmaydi
#   - 01_base_fixes.sql: migratsiyalarda yo'q ustun va jadvallar
#   - order_files jadvali uni o'zgartiradigan migratsiyalardan OLDIN yaratiladi
#   - bookfactory.uz ga so'rov yuboradigan pg_cron vazifalari (crm-tick, ig-followup) O'RNATILMAYDI
#   - begin/commit olib tashlanadi — butun fayl bitta tranzaksiya: xato bo'lsa hech narsa qo'llanmaydi
set -euo pipefail
cd "$(dirname "$0")/.."

emit() { echo; echo "-- ===== $1 ====="; cat "$1"; echo; }

{
  # Namuna INSERT'larsiz boshlang'ich sxema (order_counters va agency_settings urug'i qoladi)
  echo "-- ===== schema.sql (namunasiz) ====="
  awk '
    /^INSERT INTO (employees|clients) / { skip = 1 }
    skip { if ($0 ~ /;[[:space:]]*$/) skip = 0; next }
    { print }
  ' schema.sql
  emit birtizim/01_base_fixes.sql
  emit migrations/20261119_order_files_r2.sql
  for f in migrations/*.sql; do
    case "$f" in
      migrations/20261119_order_files_r2.sql) continue ;;
      migrations/20261214_crm_tick_cron.sql|migrations/20261218_ig_followup.sql) echo "-- SKIPPED (pg_cron → bookfactory.uz): $f"; continue ;;
    esac
    emit "$f"
  done
  emit birtizim/02_after_migrations.sql
} | sed -E 's/^[[:space:]]*(begin|commit)[[:space:]]*;[[:space:]]*$/-- \1/I'
