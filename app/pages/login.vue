<script setup lang="ts">
import type { AuthResponse } from '~/composables/useAuth'

definePageMeta({ layout: false })

const { setSession, isVerified } = useAuth()
const { last, remember } = useLastLogin()
const route = useRoute()

const showEmail = ref(false) // mobile only
const error = ref('')
const loading = ref(false)

async function submit(userData: { identifier: string; password: string }) {
  error.value = ''
  loading.value = true
  try {
    const res = await $fetch<AuthResponse>('/api/auth/login', { method: 'POST', credentials: 'include', body: { ...userData, client: 'web' }, })
    setSession(res)
    remember('password')
    await navigateTo('/')
    //uncomment the below line to enforce verification when smtp and domain issues are sorted
    //await navigateTo(isVerified.value ? (route.query.redirect as string) || '/' : '/verify')
  } catch (e: any) {
    const status = e?.response?.status ?? e?.statusCode
    error.value = apiErrorMessage(
      e,
      status === 401 ? 'invalid credentials' : 'Something went wrong. Please try again.',
    )
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="relative isolate min-h-dvh overflow-hidden bg-brand-900 lg:grid lg:grid-cols-2 lg:bg-brand-50">
    <AuthBackdrop />
    <AuthWelcome />

    <AuthPanel title="Log in">
      <div :class="showEmail ? 'hidden lg:block' : 'block'" class="space-y-3">
        <AuthOAuthButton provider="apple" :last-used="last === 'apple'" @click="remember('apple')" />
        <AuthOAuthButton provider="google" :last-used="last === 'google'" @click="remember('google')" />
        <button type="button" class="pill-glass lg:hidden" @click="showEmail = true">
          Continue with email
          <span v-if="last === 'password'" class="badge">Last used</span>
        </button>
      </div>

      <div class="hidden lg:block"><UiDivider /></div>

      <AuthLoginForm
        :class="showEmail ? 'block' : 'hidden lg:block'"
        :loading="loading"
        :error="error"
        @submit="submit"
        @back="showEmail = false"
      />

      <AuthSwitchPrompt text="Don't have an account?" link-text="Sign up" to="/register" />
      <AuthLegalLinks />
    </AuthPanel>
  </div>
</template>