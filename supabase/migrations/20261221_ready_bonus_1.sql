-- Tayyor bonusi: 0,3 → 1 ball (egasi, 2026-12-03). Kod: lib/kpi/award.ts READY_BONUS = 1.
-- 30.11 (Toşkent 00:00) dan beri berilgan bonuslar ham 1 ga — 197 ta yozuv, 59,1 → 197 ball. SQL Editor'da bajarilgan.
update public.work_logs set points = 1
where track = 'bonus' and voided_at is null and points > 0 and confirmed_at >= '2026-11-29T19:00:00Z';
