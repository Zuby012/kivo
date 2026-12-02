<script setup lang="ts">
definePageMeta({ middleware: 'auth' })
const { user, logout } = useAuth()

async function onLogout() {
  await logout()
  await navigateTo('/login')
}
</script>

<template>
  <AuthGate>
    <div class="space-y-4">
      <p>Signed in as {{ user?.username }}</p>
      <button class="btn-danger" @click="onLogout">Log out</button>
    </div>
  </AuthGate>
</template>