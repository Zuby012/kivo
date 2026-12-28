<script setup lang="ts">
import type { AuthResponse, User } from '~/composables/useAuth'

definePageMeta({ layout: false })
useHead({ title: 'Signing in… · Kivo' })

const route = useRoute()
const { setSession, refresh, access_token, user } = useAuth()
const api = useApi()

const status = ref<'processing' | 'error'>('processing')
const errorMessage = ref('')

function safeRedirect(): string {
  const r = route.query.redirect
  const target = Array.isArray(r) ? r[0] : r
  // Only allow same-origin paths — reject protocol-relative ("//evil.com") and absolute URLs.
  if (typeof target === 'string' && target.startsWith('/') && !target.startsWith('//')) return target
  return '/'
}

async function resolveUser(token: string): Promise<User | null> {
  access_token.value = token

  // Most backends expose a "me" endpoint. Try the common paths.
  for (const path of ['/api/auth/me', '/api/user/me']) {
    try {
      const me = await api<User>(path)
      if (me?.id) return me
    } catch {
      // try next
    }
  }

  // Fall back to decoding the JWT and fetching the profile by id.
  try {
    const payload = token.split('.')[1]!
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    const claims = JSON.parse(atob(padded)) as Record<string, unknown>
    const id = (claims.sub ?? claims.user_id ?? claims.id) as string | undefined
    if (id) return await api<User>(`/api/user/${id}`)
  } catch {}

  return null
}

onMounted(async () => {
  try {
    // Shape A: backend redirected with a token in the URL
    const token = typeof route.query.access_token === 'string' ? route.query.access_token : null
    if (token) {
      const me = await resolveUser(token)
      if (me) {
        setSession({ access_token: token, token_type: 'Bearer', expires_in: 3600, user: me })
        await navigateTo(safeRedirect())
        return
      }
    }

    // Shape B: backend set a refresh cookie and redirected — exchange it for a token
    if (await refresh()) {
      if (user.value) {
        await navigateTo(safeRedirect())
        return
      }
    }

    // Shape C: backend redirected with a one-time code to exchange
    const code = typeof route.query.code === 'string' ? route.query.code : null
    if (code) {
      try {
        const res = await $fetch<AuthResponse>('/api/auth/oauth/exchange', {
          method: 'POST',
          body: { code },
        })
        setSession(res)
        await navigateTo(safeRedirect())
        return
      } catch {
        // fall through
      }
    }

    errorMessage.value = 'Could not complete sign-in. Please try again.'
    status.value = 'error'
  } catch (e: any) {
    errorMessage.value = e?.message ?? 'Could not complete sign-in. Please try again.'
    status.value = 'error'
  }
})
</script>

<template>
  <div class="flex min-h-dvh flex-col items-center justify-center gap-4 bg-brand-900 p-6 text-center text-brand-50">
    <template v-if="status === 'processing'">
      <Icon name="lucide:loader-circle" class="h-10 w-10 animate-spin text-brand-400" />
      <p class="text-lg font-semibold">Signing you in…</p>
    </template>
    <template v-else>
      <Icon name="lucide:circle-alert" class="h-10 w-10 text-red-400" />
      <p class="text-lg font-semibold">{{ errorMessage }}</p>
      <div class="flex gap-3">
        <NuxtLink to="/login" class="btn-primary">Back to login</NuxtLink>
        <NuxtLink to="/" class="btn-secondary">Home</NuxtLink>
      </div>
    </template>
  </div>
</template>