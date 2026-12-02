<script setup lang="ts">
defineProps<{ message: string }>()
</script>

<template>
  <p
    role="alert"
    class="rounded-2xl bg-red-500/15 px-4 py-2.5 text-center text-sm font-medium
           text-red-200 ring-1 ring-red-400/30
           lg:bg-red-50 lg:text-red-700 lg:ring-red-200"
  >
    {{ message }}
  </p>
</template>