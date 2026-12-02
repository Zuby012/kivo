<script setup lang="ts">
definePageMeta({ middleware: 'auth', allowUnverified: true })
const { user, refresh, isVerified, logout } = useAuth()

async function recheck() {
  await refresh() // Axum returns up-to-date verification flags
  if (isVerified.value) await navigateTo('/')
}
async function onLogout() {
  await logout()
  await navigateTo('/login')
}
</script>

<template>
  <div class="card mx-auto max-w-md space-y-4">
    <h1 class="text-2xl font-bold text-brand-700">Verify your account</h1>
    <p>Verify your email or phone number to continue.</p>
    <p class="text-sm">Email verified: {{ user?.emailVerified ? 'yes' : 'no' }}</p>
    <p class="text-sm">Phone verified: {{ user?.phoneVerified ? 'yes' : 'no' }}</p>
    <button class="btn-primary w-full" @click="recheck">I've verified, continue</button>
    <button class="btn-secondary w-full" @click="onLogout">Log out</button>
  </div>
</template>