<script setup lang="ts">
defineProps<{ text: string; linkText: string; to: string }>()
</script>

<template>
  <p class="mt-6 text-center text-sm text-brand-50/80 lg:text-brand-900/70">
    {{ text }}
    <NuxtLink
      :to="to"
      class="font-semibold text-brand-400 transition hover:text-brand-200
             lg:text-brand-700 lg:hover:text-brand-500"
    >
      {{ linkText }}
    </NuxtLink>
  </p>
</template>