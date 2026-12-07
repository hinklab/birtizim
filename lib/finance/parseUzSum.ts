export interface ParseUzSumResult {
  value: number
  error: string | null
}

export function parseSingleNumberToken(tokenStr: string): ParseUzSumResult {
  let isNegative = false
  let s = tokenStr.trim()
  if (!s) return { value: 0, error: null }

  if (s.startsWith('-')) {
    isNegative = true
    s = s.slice(1).trim()
  } else if (s.startsWith('+')) {
    s = s.slice(1).trim()
  }

  if (!s) return { value: 0, error: null }

  let intPart = s
  let decPart = ''

  if (s.includes(',')) {
    const commaParts = s.split(',')
    if (commaParts.length > 2) {
      return { value: 0, error: "noto'g'ri format" }
    }
    intPart = commaParts[0].trim()
    decPart = commaParts[1].trim()
  }

  if (decPart) {
    if (!/^\d+$/.test(decPart)) {
      return { value: 0, error: "noto'g'ri format" }
    }
  }

  let cleanIntDigits = ''
  if (!intPart) {
    cleanIntDigits = '0'
  } else if (intPart.includes(' ')) {
    const groups = intPart.split(/\s+/).filter(Boolean)
    if (groups.length === 0) {
      cleanIntDigits = '0'
    } else {
      if (!/^\d{1,3}$/.test(groups[0])) {
        return { value: 0, error: "noto'g'ri guruhlash" }
      }
      for (let i = 1; i < groups.length; i++) {
        if (!/^\d{3}$/.test(groups[i])) {
          return { value: 0, error: "noto'g'ri guruhlash" }
        }
      }
      cleanIntDigits = groups.join('')
    }
  } else if (intPart.includes('.')) {
    const groups = intPart.split('.')
    if (groups.length === 0) {
      cleanIntDigits = '0'
    } else {
      if (!/^\d{1,3}$/.test(groups[0])) {
        return { value: 0, error: "noto'g'ri guruhlash" }
      }
      for (let i = 1; i < groups.length; i++) {
        if (!/^\d{3}$/.test(groups[i])) {
          return { value: 0, error: "noto'g'ri guruhlash" }
        }
      }
      cleanIntDigits = groups.join('')
    }
  } else {
    if (!/^\d+$/.test(intPart)) {
      return { value: 0, error: "noto'g'ri format" }
    }
    cleanIntDigits = intPart
  }

  const intVal = parseInt(cleanIntDigits, 10) || 0
  const decVal = decPart ? parseFloat('0.' + decPart) || 0 : 0
  let val = intVal + decVal
  if (isNegative) val = -val

  return { value: val, error: null }
}

export function parseUzSum(val: any): ParseUzSumResult {
  if (val === null || val === undefined) {
    return { value: 0, error: null }
  }

  if (typeof val === 'number') {
    if (isNaN(val)) return { value: 0, error: null }
    return { value: val, error: null }
  }

  let str = String(val).replace(/[\u00A0\u202F]/g, ' ').trim()
  if (!str) return { value: 0, error: null }

  str = str.replace(/[^\d\s.,+\-*/]/g, '').trim()
  if (!str) return { value: 0, error: null }

  const parts = str.split(/([+\-*/])/).map(p => p.trim()).filter(Boolean)
  if (parts.length === 0) return { value: 0, error: null }

  const tokens: (number | string)[] = []
  let i = 0
  if (parts[0] === '+' || parts[0] === '-') {
    if (parts.length < 2) return { value: 0, error: "noto'g'ri format" }
    const firstNum = parseSingleNumberToken(parts[0] + parts[1])
    if (firstNum.error) return { value: 0, error: firstNum.error }
    tokens.push(firstNum.value)
    i = 2
  }

  while (i < parts.length) {
    const part = parts[i]
    if (['+', '-', '*', '/'].includes(part)) {
      tokens.push(part)
      i++
    } else {
      const numRes = parseSingleNumberToken(part)
      if (numRes.error) return { value: 0, error: numRes.error }
      tokens.push(numRes.value)
      i++
    }
  }

  if (tokens.length % 2 === 0) {
    return { value: 0, error: "noto'g'ri format" }
  }

  const pass1: (number | string)[] = []
  let idx = 0
  while (idx < tokens.length) {
    const item = tokens[idx]
    if (item === '*' || item === '/') {
      const prevNum = pass1.pop() as number
      const nextNum = tokens[idx + 1] as number
      if (typeof prevNum !== 'number' || typeof nextNum !== 'number') {
        return { value: 0, error: "noto'g'ri format" }
      }
      if (item === '*') {
        pass1.push(prevNum * nextNum)
      } else {
        if (nextNum === 0) return { value: 0, error: "nolga bo'lish xatosi" }
        pass1.push(prevNum / nextNum)
      }
      idx += 2
    } else {
      pass1.push(item)
      idx++
    }
  }

  let result = pass1[0] as number
  if (typeof result !== 'number') return { value: 0, error: "noto'g'ri format" }

  let j = 1
  while (j < pass1.length) {
    const op = pass1[j] as string
    const nextVal = pass1[j + 1] as number
    if (typeof nextVal !== 'number') return { value: 0, error: "noto'g'ri format" }

    if (op === '+') {
      result += nextVal
    } else if (op === '-') {
      result -= nextVal
    }
    j += 2
  }

  return { value: result, error: null }
}
