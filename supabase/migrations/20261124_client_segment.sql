-- Mijoz turi: B2B (taşkilot, dökon, o'quv markazi) yoki B2C (şaxsiy xaridor).
-- Mijoz yaratish/tahrirlashda tanlanadi; buyurtma formasida şu mijoz tanlansa — buyurtma turi o'zi qo'yiladi.
-- Ustun bo'sh bo'lishi mumkin (eski mijozlar) — u holda buyurtma formasi eski qoidadan foydalanadi.
ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS customer_segment TEXT CHECK (customer_segment IN ('b2b', 'b2c'));
