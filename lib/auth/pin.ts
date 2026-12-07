import 'server-only'
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

// PIN kod: 4 ta raqam. Bazada faqat xesh (scrypt + tasodifiy tuz), PINning o'zi hech qayerda saqlanmaydi.

export const PIN_LENGTH = 4
/** Shuncha marta noto'g'ri kiritilsa — sessiya yopiladi, login va parol bilan qayta kiriladi */
export const PIN_MAX_ATTEMPTS = 5

export const isValidPin = (pin: unknown): pin is string => typeof pin === 'string' && new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin)

export function hashPin(pin: string): string {
  const salt = randomBytes(16)
  const hash = scryptSync(pin, salt, 32)
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`
}

export function checkPin(pin: string, stored: string): boolean {
  const [algo, saltHex, hashHex] = stored.split('$')
  if (algo !== 'scrypt' || !saltHex || !hashHex) return false
  const expected = Buffer.from(hashHex, 'hex')
  const actual = scryptSync(pin, Buffer.from(saltHex, 'hex'), expected.length)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
