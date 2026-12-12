-- Qirqiş balli 2 baravar (egasi, 2026-12-12): 1-qirqiş va 2-qirqiş — tayyorlaş 1 → 2, bir nusxaga 0,067 → 0,134
-- (per100thin rejimi qoladi). Faqat Book Factory (bflogin). Bugundan — eski work_logs qayta hisoblanmaydi.
-- Service key orqali bajarilgan (2026-12-12).
update public.kpi_rates set
  setup_points = 2,
  per_copy = 0.134,
  updated_at = now()
where track in ('rezka', 'rezka1')
  and company_id = 'e6635dce-9ae5-4876-9e8c-017befcb16bf';
