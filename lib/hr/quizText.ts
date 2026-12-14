// Test savollarini matndan olish: admin savollarni AI (Claude, ChatGPT) da tayyorlab, shu ko'rinishda qo'yadi:
//
//   1. Savol matni?
//   A) birinchi variant
//   B) ikkinchi variant
//   C) uchinchi variant
//   D) to'rtinchi variant
//   Javob: B

export type DraftQuestion = { id?: string; question: string; options: string[]; correct: number }

const LETTERS = 'ABCDEF'

/** Darslik matnidan savol tuzish uchun AI'ga beriladigan so'rov (nusxalanadi) */
export function quizPrompt(title: string, transcript: string, count = 15) {
  return [
    `Quyida "${title}" video darsligining to'liq matni. Shu matn asosida xodim darsni tushunganini tekshiradigan ${count} ta test savoli tuz.`,
    "Talablar: savollar faqat matndagi ma'lumotga tayansin; har savolda 4 ta variant, bittasi to'g'ri; noto'g'ri variantlar ishonarli bo'lsin;",
    "savollar o'zbek tilida (lotin), qisqa va aniq. Javobni FAQAT quyidagi ko'rinishda ber, boshqa gap qo'shma:",
    '',
    '1. Savol matni?',
    'A) variant',
    'B) variant',
    'C) variant',
    'D) variant',
    'Javob: B',
    '',
    '--- DARSLIK MATNI ---',
    transcript.trim(),
  ].join('\n')
}

/** Matndan savollarni ajratadi. Xato qatorlar o'tkazib yuboriladi; natija va nechta savol tashlanganini qaytaradi */
export function parseQuizText(text: string): { questions: DraftQuestion[]; skipped: number } {
  const blocks = text.replace(/\r/g, '').split(/\n(?=\s*\d+\s*[.)]\s+)/)
  const questions: DraftQuestion[] = []
  let skipped = 0
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean)
    if (!lines.length) continue
    const head = lines[0].match(/^\d+\s*[.)]\s*(.+)$/)
    if (!head) continue
    let question = head[1].trim()
    const options: string[] = []
    let answer: string | null = null
    for (const l of lines.slice(1)) {
      const opt = l.match(/^([A-Fa-f])\s*[).:-]\s*(.+)$/)
      const ans = l.match(/^(?:javob|to['‘’`]?g['‘’`]?ri\s+javob|answer|ответ)\s*[:\-–]\s*([A-Fa-f])/i)
      if (ans) answer = ans[1].toUpperCase()
      else if (opt && options.length === LETTERS.indexOf(opt[1].toUpperCase())) options.push(opt[2].replace(/\s*\*+$/, '').trim())
      else if (!options.length) question += ' ' + l
    }
    const correct = answer ? LETTERS.indexOf(answer) : -1
    if (question && options.length >= 2 && correct >= 0 && correct < options.length) questions.push({ question, options, correct })
    else skipped++
  }
  return { questions, skipped }
}
