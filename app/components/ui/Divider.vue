<script setup lang="ts">
withDefaults(defineProps<{ label?: string }>(), { label: 'or' })
</script>

<template>
  <div
    class="my-6 flex items-center gap-3 text-xs uppercase tracking-wide
           text-brand-200/60 lg:text-brand-700/60"
  >
    <span class="h-px flex-1 bg-brand-200/20 lg:bg-brand-200" />
    {{ label }}
    <span class="h-px flex-1 bg-brand-200/20 lg:bg-brand-200" />
  </div>
</template>