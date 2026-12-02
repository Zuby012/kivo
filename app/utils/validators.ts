import { parsePhoneNumberFromString } from 'libphonenumber-js'

export function validateUsername(v: string): string {
  if (!v.trim()) return 'Username is required'
  if (v.trim().length > 30) return 'Username can not be more than 30 characters'
  if (v.trim().length < 3) return 'Username can not be less than 3 characters'
  if (!/^[A-Za-z0-9_]+$/.test(v)) return 'Only letters, numbers and underscores are allowed'
  return ''
}

// Unicode letters (plus combining marks), so names in any alphabet work
export function validateName(v: string): string {
  if (!v) return ''
  if (v.trim().length > 50) return 'Name can not be more than 50 characters'
  return /^\p{L}[\p{L}\p{M} '’-]*$/u.test(v) ? '' : 'Use letters, -, \' only'
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function validateEmail(v: string): string {
  const value = v.trim()
  if (!value) return ''
  return EMAIL.test(value) ? '' : 'Enter a valid email address'
}

// Needs the country code (+...), since there's no country picker
export function validatePhone(v: string): string {
  const value = v.trim()
  if (!value) return ''
  if (!value.startsWith('+')) return 'Include the country code, e.g. +243 123 456 789'
  return parsePhoneNumberFromString(value)?.isValid() ? '' : 'Enter a valid phone number'
}

// "+243 123 456 789" -> "+243123456789"
export function normalizePhone(v: string): string | undefined {
  return parsePhoneNumberFromString(v.trim())?.number
}

export const passwordRules = [
  { key: 'length', label: 'At least 8 characters and at most 128 characters', test: (v: string) => v.length >= 8 && v.length <= 128 },
  { key: 'upper', label: 'One uppercase letter', test: (v: string) => /\p{Lu}/u.test(v) },
  { key: 'lower', label: 'One lowercase letter', test: (v: string) => /\p{Ll}/u.test(v) },
  { key: 'number', label: 'One number', test: (v: string) => /\d/.test(v) },
  { key: 'symbol', label: 'One symbol', test: (v: string) => /[^\p{L}\p{N}\s]/u.test(v) },
]