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
    const registered = await $fetch<AuthResponse | undefined>('/api/auth/register', {
      method: 'POST',
      body: payload,
    })

    const session = registered?.accessToken
      ? registered
      : await $fetch<AuthResponse>('/api/auth/login', {
          method: 'POST',
          body: { identifier: payload.username, password: payload.password },
        })

    setSession(session)
    await navigateTo('/')
    //uncomment the below line to enforce verification when smtp and domain issues are sorted
    //await navigateTo(isVerified.value ? '/' : '/verify')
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