<script setup lang="ts">
const props = defineProps<{ src?: string | null; name: string; online?: boolean }>()
const initial = computed(() => props.name.trim().charAt(0).toUpperCase() || '?')
</script>

<template>
  <span class="relative inline-block shrink-0 rounded-full">
    <img v-if="src" :src="src" :alt="name" class="h-full w-full rounded-full object-cover" />
    <span
      v-else
      aria-hidden="true"
      class="grid h-full w-full place-items-center rounded-full bg-brand-500 font-bold text-white"
    >
      {{ initial }}
    </span>
    <span
      v-if="online"
      class="absolute bottom-0 right-0 block h-3 w-3 rounded-full bg-green-500 ring-2 ring-brand-900"
    />
  </span>
</template>