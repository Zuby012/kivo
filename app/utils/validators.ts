import { parsePhoneNumberFromString } from 'libphonenumber-js'

// Must stay in sync with the backend's RESERVED_USERNAMES list in the Axum
// codebase. Lower-cased for comparison — validation is case-insensitive for
// reserved names ("Admin" is also blocked). Backend does not distinguish
// between "taken" and "reserved" in its response —
// the same message is shown for both so users can't tell which is which.
export const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'moderator',
  'mod',
  'creator',
  'owner',
  'root',
  'superuser',
  'superadmin',
  'sysadmin',
  'system',
  'support',
  'staff',
  'official',
  'help',
  'helpdesk',
  'noreply',
  'no_reply',
  'info',
  'contact',
  'kivo',
  'kivo_official',
  'kivo_support',
  'kivo_team',
  'kivo_admin',
])

// ---------- profile-field validators ----------

// Control chars: U+0000–U+001F, U+007F (DEL). Two variants:
// - ALL_CTRL: no control chars at all (nickname, image URL)
// - SOME_CTRL: allows \t (0x09), \n (0x0A), \r (0x0D) — for bio/about textareas
const ALL_CTRL_RE = /[\x00-\x1F\x7F]/
const SOME_CTRL_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/
const WHITESPACE_OR_CTRL_RE = /[\s\x00-\x1F\x7F]/
const DISALLOWED_URL_CHARS_RE = /[\s\x00-\x1F\x7F"'`<>]/
// Reject angle brackets on text fields (nickname, bio, about) — pre-emptive
// XSS hardening, safe on render because Vue auto-escapes but adds a layer of
// defense in case user data is ever rendered outside Vue (email templates,
// native client, another website).
const ANGLE_BRACKET_RE = /[<>]/

// Bidirectional override chars (U+202A–U+202E, U+2066–U+2069). Not XSS,
// but a phishing vector — text can visually read "google.com" while the
// actual bytes say "moc.elgoog".
const BIDI_RE = /[\u202A-\u202E\u2066-\u2069]/

export function validateUsername(v: string): string {
  if (!v.trim()) return 'Username is required'
  if (v.trim().length > 30) return 'Username can not be more than 30 characters'
  if (v.trim().length < 3) return 'Username can not be less than 3 characters'
  if (!/^[A-Za-z0-9_]+$/.test(v)) return 'Only letters, numbers and underscores are allowed'
  if (RESERVED_USERNAMES.has(v.trim().toLowerCase())) {
    return 'Username is taken or invalid'
  }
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

export function validateNickname(v: string): string {
  if (!v) return ''
  if (v.length > 50) return 'Nickname can not be more than 50 characters'
  if (ALL_CTRL_RE.test(v)) return 'Nickname contains invalid characters'
  if (ANGLE_BRACKET_RE.test(v)) return 'Nickname cannot contain < or >'
  if (BIDI_RE.test(v)) return 'Nickname contains invalid characters'
  return ''
}

export function validateBio(v: string): string {
  if (!v) return ''
  if (v.length > 500) return 'Bio can not be more than 500 characters'
  if (SOME_CTRL_RE.test(v)) return 'Bio contains invalid characters'
  if (ANGLE_BRACKET_RE.test(v)) return 'Bio cannot contain < or >'
  if (BIDI_RE.test(v)) return 'Bio contains invalid characters'
  return ''
}

export function validateAbout(v: string): string {
  if (!v) return ''
  if (v.length > 2000) return 'About can not be more than 2000 characters'
  if (SOME_CTRL_RE.test(v)) return 'About contains invalid characters'
  if (ANGLE_BRACKET_RE.test(v)) return 'About cannot contain < or >'
  if (BIDI_RE.test(v)) return 'About contains invalid characters'
  return ''
}

export function validateImage(v: string): string {
  if (!v) return ''
  if (v.length > 500) return 'Image URL can not be more than 500 characters'
  if (WHITESPACE_OR_CTRL_RE.test(v)) return 'Image URL cannot contain spaces or control characters'
  if (DISALLOWED_URL_CHARS_RE.test(v)) return 'Image URL contains invalid characters'
  let parsed: URL
  try {
    parsed = new URL(v)
  } catch {
    return 'Image URL must start with http:// or https://'
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'Image URL must start with http:// or https://'
  }
  return ''
}

// Returns the current date as YYYY-MM-DD (local time). Used to compare against
// user input for the "not in the future" check.
function todayISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function validateDateOfBirth(v: string): string {
  if (!v) return ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return 'Date of birth must be YYYY-MM-DD'
  const [y, m, d] = v.split('-').map(Number) as [number, number, number]
  const date = new Date(y, m - 1, d)
  // Reject roll-over (e.g. "2024-02-30" becomes "2024-03-01")
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
    return 'Invalid date'
  }
  if (v > todayISO()) return 'Date of birth cannot be in the future'
  return ''
}