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
  id: number
  username: string
  email: string | null
  phone: string | null
  emailVerified: boolean
  phoneVerified: boolean
}

export interface AuthResponse {
  accessToken: string
  user: User
}

// Client-side only. Never call refresh() during SSR.
let refreshing: Promise<boolean> | null = null

export const useAuth = () => {
  const user = useState<User | null>('user', () => null)
  const accessToken = useState<string | null>('accessToken', () => null)

  const isVerified = computed(
    () => !!user.value && (user.value.emailVerified || user.value.phoneVerified),
  )

  // Reads `exp` for UX only. Axum is what actually verifies the signature.
  function tokenValid(skewSeconds = 30) {
  if (!accessToken.value) return false
  try {
    const payload = accessToken.value.split('.')[1]
    if (!payload) return false
    const b64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const { exp } = JSON.parse(atob(b64)) as { exp?: number }
    return typeof exp === 'number' && exp * 1000 > Date.now() + skewSeconds * 1000
  } catch {
    return false
  }
}

  function setSession(res: AuthResponse) {
    accessToken.value = res.accessToken
    user.value = res.user
  }

  function clear() {
    accessToken.value = null
    user.value = null
  }

  // Shared promise so simultaneous calls don't each rotate the cookie
  function refresh(): Promise<boolean> {
    if (refreshing) return refreshing
    refreshing = $fetch<AuthResponse>('/api/auth/refresh', { method: 'POST' })
      .then((res) => { setSession(res); return true })
      .catch(() => { clear(); return false })
      .finally(() => { refreshing = null })
    return refreshing
  }

  async function logout() {
    try { await $fetch('/api/auth/logout', { method: 'POST' }) } finally { clear() }
  }

  return { user, accessToken, isVerified, tokenValid, setSession, refresh, logout }
}