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

// ── 3. Tozalash (--reset): oldingi test lid va mijozlar o'chiriladi. Bu bazada faqat test ma'lumot bor ──
if (process.argv.includes('--reset')) {
  const all = '00000000-0000-0000-0000-000000000000'
  must(await db.from('lead_events').delete().neq('id', all), 'reset lead_events')
  must(await db.from('leads').delete().neq('id', all), 'reset leads')
  must(await db.from('clients').delete().neq('id', all), 'reset clients')
  console.log('eski test ma\'lumot o\'chirildi')
}

// ── 4. Test mijozlar (umumiy — biror sohaga bog'lanmagan) ──
const clients = [
  ['company', 'Test', 'Mijoz 1', 'Test kompaniya A', '+998900000101', 'b2b', 'vip'],
  ['company', 'Test', 'Mijoz 2', 'Test kompaniya B', '+998900000102', 'b2b', 'active'],
  ['company', 'Test', 'Mijoz 3', 'Test kompaniya C', '+998900000103', 'b2b', 'active'],
  ['individual', 'Test', 'Mijoz 4', null, '+998900000104', 'b2c', 'active'],
  ['individual', 'Test', 'Mijoz 5', null, '+998900000105', 'b2c', 'active'],
  ['individual', 'Test', 'Mijoz 6', null, '+998900000106', 'b2c', 'inactive'],
]
const cli = []
for (const [i, c] of clients.entries()) {
  const [type, first_name, last_name, company_name, phone_primary, customer_segment, status] = c
  const found = must(await db.from('clients').select('id').eq('phone_primary', phone_primary).maybeSingle(), 'client?')
  cli.push(found?.id || must(await db.from('clients').insert({
    type, first_name, last_name, company_name, phone_primary, customer_segment, status,
    client_code: `#Test${String(i + 1).padStart(4, '0')}`, source: i % 2 ? 'Instagram DM' : 'Qönğiroq', assigned_manager_id: i % 2 ? emp.dilnoza : emp.sardor,
    notes: 'Test mijoz — namuna ma\'lumot',
  }).select('id').single(), `client ${i + 1}`).id)
}
console.log('test mijozlar:', cli.length)

// ── Sabablar: BookFactory migratsiyasidan kelgan, kitob bosmaxonasiga xos nomlar umumiylariga almashtiriladi ──
for (const [from, to] of [['PDF tayyor emas', 'Maʼlumot toʻliq emas'], ['Tiraj kiçik', 'Hajm kiçik'], ['Tiraj kichik', 'Hajm kiçik']]) {
  must(await db.from('lead_reasons').update({ label: to }).eq('label', from), 'reason rename')
}

// ── 5. Test lidlar: voronkaning har bosqichida, har birida test xabar ──
const reasons = must(await db.from('lead_reasons').select('id, kind, label').eq('active', true), 'reasons')
const reason = (kind, n = 0) => reasons.filter((r) => r.kind === kind)[n]?.id || null
const msg = (from, text, min, channel = 'instagram') => ({ from, text, at: ago(min), channel })
const phone = (n) => `+9989000002${String(n).padStart(2, '0')}`

const existing = must(await db.from('leads').select('id').limit(1), 'leads?')
if (!existing.length) {
  const leads = [
    // Yangi so'rov
    { stage: 'new', source: 'Instagram DM', instagram: 'test_user_1', phone: phone(1), first_message: 'Test xabar: narxini bilmoqchi edim', created_at: ago(5), last_inbound_at: ago(5), messages: [msg('client', 'Test xabar: narxini bilmoqchi edim', 5)], request: { amount: 1000000 } },
    { stage: 'new', source: 'Telegram', telegram: 'test_user_2', phone: phone(2), first_message: 'Test xabar: qachon tayyor bo‘ladi?', created_at: ago(8), last_inbound_at: ago(8), assigned_to: emp.dilnoza, messages: [msg('client', 'Test xabar: qachon tayyor bo‘ladi?', 8, 'telegram')], request: { amount: 2000000 } },
    // Telefonni ko'tarmadi
    { stage: 'no_answer', source: 'Qönğiroq', phone: phone(3), first_message: 'Test: qo‘ng‘iroq qilindi, javob bermadi', created_at: ago(90), assigned_to: emp.sardor, attempts: 1, last_attempt_at: ago(30), first_contact_at: ago(85), request: { amount: 3000000 } },
    { stage: 'no_answer', source: 'Instagram DM', instagram: 'test_user_4', phone: phone(4), first_message: 'Test xabar: raqamimni qoldiraman', created_at: ago(70), assigned_to: emp.dilnoza, attempts: 1, last_attempt_at: ago(20), first_contact_at: ago(65), messages: [msg('client', 'Test xabar: raqamimni qoldiraman', 70)], request: { amount: 1500000 } },
    // O'ylab ko'radi
    { stage: 'thinking', source: 'Instagram DM', instagram: 'test_user_5', phone: phone(5), first_message: 'Test xabar: o‘ylab ko‘raman', created_at: ago(2900), assigned_to: emp.dilnoza, first_contact_at: ago(2890), reason_id: reason('thinking', 0), next_contact_at: day(2), messages: [msg('client', 'Test xabar: o‘ylab ko‘raman', 2900), msg('manager', 'Test javob: yaxshi, ertaga aloqaga chiqaman', 2895)], request: { amount: 5000000 } },
    { stage: 'thinking', source: 'Tanişlar orqali', phone: phone(6), first_message: 'Test: sherigi bilan maslahatlashadi', created_at: ago(4300), assigned_to: emp.sardor, first_contact_at: ago(4290), reason_id: reason('thinking', 1), next_contact_at: day(4), request: { amount: 8000000 } },
    // Jarayon
    { stage: 'in_progress', source: 'Telegram', telegram: 'test_user_7', phone: '+998900000101', first_message: 'Test xabar: buyurtma bermoqchiman', created_at: ago(1400), assigned_to: emp.sardor, first_contact_at: ago(1395), client_id: cli[0], last_inbound_at: ago(1380), messages: [msg('client', 'Test xabar: buyurtma bermoqchiman', 1400, 'telegram'), msg('manager', 'Test javob: albatta, tafsilotlarni yozing', 1395, 'telegram'), msg('client', 'Test xabar: yubordim', 1380, 'telegram')], request: { amount: 12000000 } },
    { stage: 'in_progress', source: 'Ofisga keldi', phone: '+998900000102', first_message: 'Test: ofisga keldi, shartnoma tayyorlanmoqda', created_at: ago(1300), assigned_to: emp.dilnoza, first_contact_at: ago(1295), client_id: cli[1], request: { amount: 7500000 } },
    // Bekor
    { stage: 'lost', source: 'Instagram DM', instagram: 'test_user_9', phone: phone(9), first_message: 'Test xabar: narxi qimmat ekan', created_at: ago(7000), assigned_to: emp.dilnoza, first_contact_at: ago(6990), reason_id: reason('lost', 0), request: { amount: 900000 } },
    { stage: 'lost', source: 'Qönğiroq', phone: phone(10), first_message: 'Test: boshqa joydan oldi', created_at: ago(9000), assigned_to: emp.sardor, first_contact_at: ago(8990), reason_id: reason('lost', 1), request: { amount: 4000000 } },
    // Arxiv: yakunlangan va bekor bo'lgan test lidlar
    { stage: 'in_progress', result: 'won', source: 'Instagram DM', instagram: 'test_user_11', phone: '+998900000103', first_message: 'Test xabar: buyurtma yakunlandi', created_at: ago(20000), assigned_to: emp.dilnoza, first_contact_at: ago(19990), client_id: cli[2], archived_at: ago(10000), request: { amount: 15000000 } },
    { stage: 'lost', source: 'Telegram', telegram: 'test_user_12', phone: phone(12), first_message: 'Test: arxivdagi bekor lid', created_at: ago(26000), assigned_to: emp.sardor, first_contact_at: ago(25990), reason_id: reason('lost', 2), archived_at: ago(20000), request: { amount: 2500000 } },
  ]
  // Birma-bir: ommaviy qo'shishda yo'q maydonlar null bo'lib ketadi (jadval standartlari ishlamaydi)
  const rows = []
  for (const l of leads) rows.push(must(await db.from('leads').insert({ line: 'factory', messages: [], request: {}, ...l }).select('id, stage, assigned_to, created_at').single(), 'lead'))
  must(await db.from('lead_events').insert(rows.map((r) => ({ lead_id: r.id, type: 'created', to_stage: 'new', created_at: r.created_at, actor_id: r.assigned_to }))), 'lead_events')
  console.log('test lidlar:', rows.length)
} else {
  console.log('lidlar allaqachon bor — qo‘shilmadi')
}
console.log('tayyor')
