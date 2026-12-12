<script setup lang="ts">
const props = defineProps<{ loading?: boolean }>()
const { user } = useAuth()

// Skeleton only until the page is ready for the first time. After that, token
// refreshes and re-fetches happen in the background and never bring it back.
const ready = ref(false)
watch(
  () => !!user.value && !props.loading,
  (ok) => { if (ok) ready.value = true },
  { immediate: true },
)
</script>

<template>
  <ClientOnly>
    <slot v-if="!ready" name="skeleton" />
    <slot v-else-if="user" />

    <!-- rendered on the server and before the app mounts -->
    <template #fallback><slot name="skeleton" /></template>
  </ClientOnly>
</template>