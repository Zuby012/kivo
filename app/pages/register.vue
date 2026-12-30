<script setup lang="ts">
import type { AuthResponse, RegisterPayload } from '~/composables/useAuth'

definePageMeta({ layout: false })
useHead({ title: 'Create account · Kivo' })

const { setSession, isVerified } = useAuth()
const { remember } = useLastLogin()
const error = ref('')
const loading = ref(false)

async function submit(payload: RegisterPayload) {
  error.value = ''
  loading.value = true
  try {
    const deviceId = getOrCreateDeviceId()
    const headers: Record<string, string> = {}
    if (deviceId) headers['X-Device-Id'] = deviceId

    const registered = await $fetch<AuthResponse | undefined>('/api/auth/register', {
      method: 'POST',
      body: payload,
      headers,
    })

    const session = registered?.access_token
      ? registered
      : await $fetch<AuthResponse>('/api/auth/login', {
          method: 'POST',
          body: { identifier: payload.username, password: payload.password },
          headers,
        })

    setSession(session)
    await navigateTo('/')
  } catch (e) {
    error.value = apiErrorMessage(e)
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="relative isolate min-h-dvh bg-brand-900 lg:grid lg:grid-cols-2 lg:bg-brand-50">
    <AuthBackdrop />
    <AuthWelcome
      title="Join"
      message="Create your account in a minute. Your people, your conversations and your store are one step away."
    />

    <AuthPanel title="Create your account" compact>
      <div class="space-y-3">
        <AuthOAuthButton provider="apple" @click="remember('apple')" />
        <AuthOAuthButton provider="google" @click="remember('google')" />
      </div>

      <UiDivider label="or sign up with email" />

      <AuthRegisterForm :loading="loading" :error="error" @submit="submit" />
      <AuthSwitchPrompt text="Already have an account?" link-text="Log in" to="/login" />
      <AuthLegalLinks />
    </AuthPanel>
  </div>
</template>