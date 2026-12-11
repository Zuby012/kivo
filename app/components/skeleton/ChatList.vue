<script setup lang="ts">
withDefaults(defineProps<{ rows?: number; filterButton?: boolean }>(), {
  rows: 10,
  filterButton: false,
})
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <!-- search -->
    <div class="flex items-center gap-3 px-4">
      <SkeletonBlock class="h-12 flex-1 rounded-2xl" />
      <SkeletonBlock v-if="filterButton" class="h-12 w-12 shrink-0 rounded-2xl" />
    </div>

    <!-- filter chips: All, Unread, Groups, Direct -->
    <div class="flex gap-2 overflow-hidden px-4 py-4">
      <SkeletonBlock class="h-9 w-14 rounded-full" />
      <SkeletonBlock class="h-9 w-24 rounded-full" />
      <SkeletonBlock class="h-9 w-20 rounded-full" />
      <SkeletonBlock class="h-9 w-20 rounded-full" />
    </div>

    <!-- chat rows (extra rows are clipped) -->
    <div class="min-h-0 flex-1 space-y-1 overflow-hidden px-2">
      <SkeletonChatRow
        v-for="n in rows"
        :key="n"
        :i="n"
        :active="n === 1"
        :badge="n <= 2"
      />
    </div>
  </div>
</template>