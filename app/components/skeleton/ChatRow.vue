<script setup lang="ts">
const props = defineProps<{ i?: number; badge?: boolean; active?: boolean }>()

// Varied widths so the rows look like real text
const names = ['w-24', 'w-32', 'w-20', 'w-28', 'w-24', 'w-32']
const previews = ['w-40', 'w-32', 'w-24', 'w-36', 'w-28', 'w-44']
const pick = (list: string[]) => list[(props.i ?? 0) % list.length]
</script>

<template>
  <div class="flex items-center gap-3 rounded-2xl px-3 py-3" :class="active && 'bg-brand-700/25'">
    <SkeletonBlock class="h-12 w-12 shrink-0 rounded-full" />
    <div class="min-w-0 flex-1 space-y-2">
      <SkeletonBlock class="h-4 rounded-md" :class="pick(names)" />
      <SkeletonBlock class="h-3 rounded-md" :class="pick(previews)" />
    </div>
    <div class="flex shrink-0 flex-col items-end gap-2">
      <SkeletonBlock class="h-3 w-10 rounded-md" />
      <SkeletonBlock v-if="badge" class="h-5 w-5 rounded-full" />
    </div>
  </div>
</template>