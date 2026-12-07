// birtizim: bo'sh bazaga admin hisobi va namuna ma'lumot qo'shadi (lokal ishlab chiqish va demo uchun).
//   node scripts/birtizim-seed.mjs
// .env.local dan NEXT_PUBLIC_SUPABASE_URL va SUPABASE_SERVICE_ROLE_KEY ni o'qiydi. Qayta ishga tushirsa — takror qo'shmaydi.
// Admin hisobi PAROLSIZ yaratiladi: lokalda DEV_BYPASS_AUTH=1 orqali kiriladi, parolni egasi keyin o'zi qo'yadi.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
)
const url = env.NEXT_PUBLIC_SUPABASE_URL
if (!url || !/vlfqsjksajmfaubjbmeo/.test(url)) throw new Error('Bu skript faqat birtizim bazasi uchun (manzil mos kelmadi)')
const db = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } })

const ADMIN_EMAIL = 'admin@birtizim.com'
const must = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data }
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString()
const day = (d) => new Date(Date.now() + d * 86400_000).toISOString().slice(0, 10)

// ── 1. Admin kirish hisobi ──
let authUser = (must(await db.auth.admin.listUsers({ page: 1, perPage: 200 }), 'users').users || []).find((u) => u.email === ADMIN_EMAIL)
if (!authUser) {
  authUser = must(await db.auth.admin.createUser({ email: ADMIN_EMAIL, email_confirm: true, user_metadata: { full_name: 'Ozod (Admin)', background_off: true } }), 'createUser').user
  console.log('admin hisobi yaratildi')
}

// ── 2. Xodimlar ──
const staff = [
  { full_name: 'Ozod (Admin)', role: 'admin', login: 'admin', email: ADMIN_EMAIL, auth_user_id: authUser.id, phone: '+998901000001' },
  { full_name: 'Dilnoza Karimova', role: 'manager', login: 'dilnoza', email: 'dilnoza@birtizim.com', phone: '+998901000002' },
  { full_name: 'Sardor Aliyev', role: 'manager', login: 'sardor', email: 'sardor@birtizim.com', phone: '+998901000003' },
  { full_name: 'Malika Yusupova', role: 'accountant', login: 'malika', email: 'malika@birtizim.com', phone: '+998901000004' },
]
const emp = {}
for (const s of staff) {
  const found = must(await db.from('employees').select('id').eq('email', s.email).maybeSingle(), 'employee?')
  emp[s.login] = found?.id || must(await db.from('employees').insert({ ...s, is_active: true, hire_date: day(-200) }).select('id').single(), `employee ${s.login}`).id
}
console.log('xodimlar:', Object.keys(emp).length)

// ── 3. Mijozlar ──
const clients = [
  ['company', 'Jasur', 'Toshmatov', 'Nur Mebel', '+998911112201', 'b2b', 'vip'],
  ['company', 'Aziza', 'Rahimova', 'Sharq Tekstil', '+998911112202', 'b2b', 'active'],
  ['company', 'Bobur', 'Ergashev', 'Orzu Reklama', '+998911112203', 'b2b', 'active'],
  ['individual', 'Kamola', 'Saidova', null, '+998911112204', 'b2c', 'active'],
  ['individual', 'Otabek', 'Nazarov', null, '+998911112205', 'b2c', 'active'],
  ['company', 'Shahnoza', 'Qodirova', 'Ziyo Nashr', '+998911112206', 'b2b', 'active'],
  ['individual', 'Rustam', 'Xolmatov', null, '+998911112207', 'b2c', 'inactive'],
  ['company', 'Madina', 'Usmonova', 'Baraka Savdo', '+998911112208', 'b2b', 'active'],
]
const cli = []
for (const [i, c] of clients.entries()) {
  const [type, first_name, last_name, company_name, phone_primary, customer_segment, status] = c
  const found = must(await db.from('clients').select('id').eq('phone_primary', phone_primary).maybeSingle(), 'client?')
  cli.push(found?.id || must(await db.from('clients').insert({
    type, first_name, last_name, company_name, phone_primary, customer_segment, status,
    client_code: `#${first_name}${String(i + 1).padStart(4, '0')}`, source: i % 2 ? 'Instagram DM' : 'Qönğiroq', assigned_manager_id: i % 2 ? emp.dilnoza : emp.sardor,
  }).select('id').single(), `client ${first_name}`).id)
}
console.log('mijozlar:', cli.length)

// ── 4. Lidlar (voronkaning har bosqichida) ──
const reasons = must(await db.from('lead_reasons').select('id, kind, label').eq('active', true), 'reasons')
const reason = (kind, n = 0) => reasons.filter((r) => r.kind === kind)[n]?.id || null
const msg = (from, text, min, channel = 'instagram') => ({ from, text, at: ago(min), channel })

const existing = must(await db.from('leads').select('id', { count: 'exact', head: false }).limit(1), 'leads?')
if (!existing.length) {
  const leads = [
    // Yangi
    { stage: 'new', source: 'Instagram DM', instagram: 'nilufar_design', phone: '+998931234501', first_message: 'Assalomu alaykum, narxlaringizni bilsam bo‘ladimi?', created_at: ago(6), last_inbound_at: ago(6), messages: [msg('client', 'Assalomu alaykum, narxlaringizni bilsam bo‘ladimi?', 6)], request: { amount: 4500000 } },
    { stage: 'new', source: 'Telegram', telegram: 'akmal_biz', phone: '+998931234502', first_message: '500 dona kerak, qancha vaqtda tayyor bo‘ladi?', created_at: ago(40), last_inbound_at: ago(40), assigned_to: emp.dilnoza, messages: [msg('client', '500 dona kerak, qancha vaqtda tayyor bo‘ladi?', 40, 'telegram')], request: { amount: 12000000, copies: 500 } },
    { stage: 'new', source: 'Qönğiroq', phone: '+998931234503', first_message: 'Telefon qildi, katalog so‘radi', created_at: ago(180), assigned_to: emp.sardor, request: { amount: 2000000 } },
    // Ko'tarmadi
    { stage: 'no_answer', source: 'Instagram DM', instagram: 'zarina.shop', phone: '+998931234504', first_message: 'Raqamimni qoldiraman', created_at: ago(1500), assigned_to: emp.dilnoza, attempts: 1, last_attempt_at: ago(300), first_contact_at: ago(1480), messages: [msg('client', 'Raqamimni qoldiraman: 93 123 45 04', 1500)], request: { amount: 3000000 } },
    { stage: 'no_answer', source: 'Ofisga keldi', phone: '+998931234505', first_message: 'Ofisga kelib ketdi, qayta qo‘ng‘iroq so‘radi', created_at: ago(4300), assigned_to: emp.sardor, attempts: 3, last_attempt_at: ago(1400), first_contact_at: ago(4200), request: { amount: 8000000 } },
    // O'ylab ko'radi
    { stage: 'thinking', source: 'Instagram DM', instagram: 'farruh_m', phone: '+998931234506', first_message: 'Narxi biroz qimmat ekan', created_at: ago(5800), assigned_to: emp.dilnoza, first_contact_at: ago(5780), reason_id: reason('thinking', 0), next_contact_at: day(1), messages: [msg('client', 'Narxi biroz qimmat ekan', 5800), msg('manager', 'Hajm oshsa narx tushadi, hisoblab beraymi?', 5790)], request: { amount: 15000000 } },
    { stage: 'thinking', source: 'Tanişlar orqali', phone: '+998931234507', first_message: 'Hamkorlari bilan maslahatlashadi', created_at: ago(8700), assigned_to: emp.sardor, first_contact_at: ago(8600), reason_id: reason('thinking', 1), next_contact_at: day(-1), request: { amount: 22000000 } },
    { stage: 'thinking', source: 'Telegram', telegram: 'gulnora_k', phone: '+998931234508', first_message: 'Keyingi oyda buyurtma beraman', created_at: ago(12000), assigned_to: emp.dilnoza, first_contact_at: ago(11900), reason_id: reason('thinking', 2), next_contact_at: day(9), request: { amount: 6000000 } },
    // Jarayon
    { stage: 'in_progress', source: 'Instagram DM', instagram: 'nurmebel.uz', phone: '+998911112201', first_message: 'Katalog bosmoqchimiz', created_at: ago(7200), assigned_to: emp.sardor, first_contact_at: ago(7190), client_id: cli[0], messages: [msg('client', 'Katalog bosmoqchimiz, 1000 dona', 7200), msg('manager', 'Albatta, maket bormi?', 7195), msg('client', 'Ha, yuboraman', 7100)], request: { amount: 34000000, copies: 1000 } },
    { stage: 'in_progress', source: 'Qönğiroq', phone: '+998911112202', first_message: 'Yorliq va qadoq kerak', created_at: ago(3000), assigned_to: emp.dilnoza, first_contact_at: ago(2990), client_id: cli[1], request: { amount: 18500000 } },
    // Bekor
    { stage: 'lost', source: 'Instagram DM', instagram: 'anvar_77', phone: '+998931234511', first_message: 'Narx?', created_at: ago(20000), assigned_to: emp.dilnoza, first_contact_at: ago(19900), reason_id: reason('lost', 0), request: { amount: 1500000 } },
    { stage: 'lost', source: 'Telegram', telegram: 'best_print', phone: '+998931234512', first_message: 'Boshqa joydan oldik', created_at: ago(26000), assigned_to: emp.sardor, first_contact_at: ago(25900), reason_id: reason('lost', 1), archived_at: ago(20000), request: { amount: 9000000 } },
    { stage: 'lost', source: 'Qönğiroq', phone: '+998931234513', first_message: 'Notanish raqam', created_at: ago(30000), assigned_to: emp.sardor, reason_id: reason('lost', 3), archived_at: ago(29000) },
    // Yakunlangan (yutilgan)
    { stage: 'in_progress', result: 'won', source: 'Instagram DM', instagram: 'ziyo.nashr', phone: '+998911112206', first_message: 'Kitob chop ettirmoqchiman', created_at: ago(40000), assigned_to: emp.dilnoza, first_contact_at: ago(39990), client_id: cli[5], archived_at: ago(15000), request: { amount: 27000000 } },
    { stage: 'in_progress', result: 'won', source: 'Tanişlar orqali', phone: '+998911112208', first_message: 'Tavsiya bilan keldim', created_at: ago(52000), assigned_to: emp.sardor, first_contact_at: ago(51900), client_id: cli[7], archived_at: ago(30000), request: { amount: 41000000 } },
  ]
  // Birma-bir: ommaviy qo'shishda yo'q maydonlar null bo'lib ketadi (jadval standartlari ishlamaydi)
  const rows = []
  for (const l of leads) rows.push(must(await db.from('leads').insert({ line: 'factory', messages: [], request: {}, ...l }).select('id, stage, assigned_to, created_at').single(), 'lead'))
  must(await db.from('lead_events').insert(rows.map((r) => ({ lead_id: r.id, type: 'created', to_stage: 'new', created_at: r.created_at, actor_id: r.assigned_to }))), 'lead_events')
  console.log('lidlar:', rows.length)
} else {
  console.log('lidlar allaqachon bor — qo‘shilmadi')
}
console.log('tayyor')
