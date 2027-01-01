export interface RegisterPayload {
  username: string
  nickname?: string
  first_name?: string
  last_name?: string
  phone?: string
  email?: string
  date_of_birth?: string // YYYY-MM-DD
  password: string
}

export interface User {
  id: string
  username: string
  nickname: string | null
  first_name: string | null
  last_name: string | null
  date_of_birth: string | null
  email: string | null
  phone: string | null
  email_verified: boolean
  phone_verified: boolean
  bio?: string | null
  about?: string | null
  image: string | null
  created_at: string
  updated_at: string
  deleted_at: string | null
  banned_at: string | null
  banned_until: string | null
  ban_reason: string | null
  last_profile_update?: string | null
}

export interface AuthResponse {
  access_token: string
  token_type: string
  expires_in: number
  user: User
}

const REFRESH_URL = '/api/auth/access-token'
const LOGOUT_URL = '/api/auth/logout'

// Client-side only. One shared request, so parallel callers don't rotate the cookie twice.
let refreshing: Promise<boolean> | null = null

export const useAuth = () => {
  const user = useState<User | null>('user', () => null)
  const access_token = useState<string | null>('access_token', () => null)

  const isVerified = computed(
    () => !!user.value && (user.value.email_verified || user.value.phone_verified),
  )

  // Reads the token's exp claim only. Axum verifies the signature, not the browser.
  function tokenValid(skewSeconds = 30): boolean {
    const token = access_token.value
    if (!token) return false
    try {
      const payload = token.split('.')[1]
      if (!payload) return false
      const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
      const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
      const { exp } = JSON.parse(atob(padded)) as { exp?: number }
      return typeof exp === 'number' && exp * 1000 > Date.now() + skewSeconds * 1000
    } catch {
      return false
    }
  }

  function is_banned(): boolean {
    if (!user.value) return false
    const now = new Date()
    const banned_until = user.value.banned_until ? new Date(user.value.banned_until) : null
    return !!user.value.banned_at && (!banned_until || banned_until > now)
  }

  function setSession(res: AuthResponse) {
    access_token.value = res.access_token
    user.value = res.user
    try { localStorage.setItem('kivo-user-id', String(res.user.id)) } catch {}
  }

  function clear() {
    access_token.value = null
    user.value = null
    try {
      localStorage.removeItem('kivo-user-id')
      // Also drop the cached device_id so the next login POST doesn't carry the
      // previous user's device_id (informational only, but confusing in logs).
      // The source of truth is keydb per-user — ensureKeys will reconcile from
      // there on the next login.
      localStorage.removeItem('kivo-device-id')
    } catch {}
  }

  // 200 -> session set, true. Any error (401: no cookie, expired, invalid) -> false.
  function refresh(): Promise<boolean> {
    if (refreshing) return refreshing
    refreshing = $fetch<AuthResponse>(REFRESH_URL, { method: 'POST' })
      .then((res) => {
        if (!res?.access_token || !res?.user) throw new Error('Invalid refresh response')
        setSession(res)
        return true
      })
      .catch(() => { clear(); return false })
      .finally(() => { refreshing = null })
    return refreshing
  }

  async function ensureSession(): Promise<boolean> {
    if(tokenValid()) return true
    return refresh()
  }

  async function logout() {
    try { await $fetch(LOGOUT_URL, { method: 'POST' }) } finally { clear() }
  }

  return { user, access_token, isVerified, tokenValid, is_banned, setSession, ensureSession, refresh, logout }
}