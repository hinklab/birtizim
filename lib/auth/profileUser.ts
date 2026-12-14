/** Tizimga kirgan foydalanuvchi (sidebar va DashboardShell konteksti uchun) */
export interface ProfileUser {
  id?: string
  name: string
  fullName?: string
  email?: string
  phone?: string
  role?: string
  avatarUrl?: string
  /** Shaxsiy orqa fon (bo'sh — standart fon) */
  backgroundUrl?: string
  employeeId?: string
  /** Lavozim nomi ("Direktor" ...) — rol bilan bir xil bo'lmasligi mumkin */
  position?: string
  /** PIN qulfi yoqilganmi (serverda, sahifa bilan birga) — null: aniqlanmadi, PinGate o'zi so'raydi */
  pinEnabled?: boolean | null
  /** Kanban Bosma filtri (user_metadata.print_printers) — /api/user/prefs ni alohida so'ramaslik uchun */
  printPrinters?: string[]
  /** Kompaniya id — jonli signal kanali uçun (lib/crm/chatLive.ts) */
  companyId?: string | null
}
