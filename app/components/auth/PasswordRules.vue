<script setup lang="ts">
defineProps<{ password: string }>()
</script>

<template>
  <ul class="mt-2 space-y-1 px-2 text-xs" aria-label="Password requirements">
    <li
      v-for="rule in passwordRules"
      :key="rule.key"
      class="flex items-center gap-2"
      :class="rule.test(password) ? 'text-brand-400 lg:text-brand-700' : 'text-red-300 lg:text-red-600'"
    >
      <span aria-hidden="true" class="w-3 text-center">{{ rule.test(password) ? '✓' : '✗' }}</span>
      {{ rule.label }}
      <span class="sr-only">{{ rule.test(password) ? '(met)' : '(not met)' }}</span>
    </li>
  </ul>
</template>