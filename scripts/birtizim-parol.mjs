// birtizim: xodim hisobiga parol qo'yadi. Parol terminalda yashirin kiritiladi — hech qayerga yozilmaydi, chatga chiqmaydi.
//   node scripts/birtizim-parol.mjs            → admin hisobi
//   node scripts/birtizim-parol.mjs dilnoza    → boshqa login
// .env.local dan NEXT_PUBLIC_SUPABASE_URL va SUPABASE_SERVICE_ROLE_KEY ni o'qiydi.
import fs from 'node:fs'
import readline from 'node:readline'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(
  fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
)
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } })

const login = (process.argv[2] || 'admin').trim().toLowerCase()
const domain = env.NEXT_PUBLIC_LOGIN_DOMAIN || 'birtizim.com'
const email = login.includes('@') ? login : `${login}@${domain}`

/** Yashirin kiritish: bosilgan tugmalar ekranga chiqmaydi */
function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(question); }
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer) })
  })
}

const fail = (m) => { console.error(m); process.exit(1) }

const { data: emp, error: empErr } = await db.from('employees').select('id, full_name, role, auth_user_id, is_active').eq('email', email).maybeSingle()
if (empErr) fail(`Xodimni o'qib bo'lmadi: ${empErr.message}`)
if (!emp) fail(`"${email}" bilan xodim topilmadi.`)

console.log(`Xodim: ${emp.full_name} (${emp.role}) — login: ${login}`)
const p1 = await ask('Yangi parol (kamida 8 belgi): ')
if (p1.length < 8) fail('Parol juda qisqa — kamida 8 belgi kerak.')
const p2 = await ask('Parolni takrorlang: ')
if (p1 !== p2) fail('Parollar mos kelmadi. Qaytadan ishga tushiring.')

let userId = emp.auth_user_id
if (userId) {
  const { error } = await db.auth.admin.updateUserById(userId, { password: p1 })
  if (error) fail(`Parol qo'yilmadi: ${error.message}`)
} else {
  // Kirish hisobi hali yo'q xodim — yaratiladi va xodim yozuviga bog'lanadi
  const { data, error } = await db.auth.admin.createUser({ email, password: p1, email_confirm: true, user_metadata: { full_name: emp.full_name } })
  if (error) fail(`Hisob yaratilmadi: ${error.message}`)
  userId = data.user.id
  const { error: linkErr } = await db.from('employees').update({ auth_user_id: userId }).eq('id', emp.id)
  if (linkErr) fail(`Hisob yaratildi, lekin xodimga bog'lanmadi: ${linkErr.message}`)
}
console.log(`Tayyor. Endi saytga "${login}" logini va shu parol bilan kirish mumkin.`)
