<script setup lang="ts">
const { user } = useAuth()
</script>

<template>
  <ClientOnly>
    <slot v-if="user" />
  </ClientOnly>
</template>