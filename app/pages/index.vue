<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

const { user, logout } = useAuth()
const api = useApi()

// Replace '/api/chats' with the endpoint your index page really needs.
// server: false because the access token only exists in the browser.
// useLazyAsyncData doesn't block navigation, so the skeleton shows right away.
const { data, status, error, refresh: reload } = useLazyAsyncData(
  'index-data',
  () => api<unknown>('/api/chats'),
  { server: false },
)

// idle = before the first fetch starts, pending = fetching
const loading = computed(() => status.value === 'idle' || status.value === 'pending')

async function onLogout() {
  await logout()
  await navigateTo('/login')
}
</script>

<template>
  <AuthGate :loading="loading">
    <template #skeleton><SkeletonChats /></template>

    <div v-if="error" class="card mx-auto max-w-md space-y-4">
      <h1 class="text-xl font-bold text-brand-700">Couldn't load your data</h1>
      <p>Check your connection and try again.</p>
      <button class="btn-primary w-full" @click="reload()">Try again</button>
    </div>

    <div v-else class="space-y-4">
      <p>Signed in as {{ user?.username }}</p>
      <!-- render `data` here -->
      <button class="btn-danger" @click="onLogout">Log out</button>
    </div>
  </AuthGate>
</template>