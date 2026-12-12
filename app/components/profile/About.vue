<script setup lang="ts">
defineProps<{ about?: string | null; joined: string }>()
</script>

<template>
  <section class="panel p-5">
    <div class="flex items-center justify-between">
      <h3 class="text-lg font-bold">About Me</h3>
      <NuxtLink
        to="/profile/edit"
        aria-label="Edit about"
        class="text-brand-200/80 transition hover:text-brand-50"
      >
        <Icon name="lucide:pencil" class="h-5 w-5" />
      </NuxtLink>
    </div>

    <p class="mt-3 text-brand-50/90">{{ about || 'Tell people a little about yourself.' }}</p>

    <div class="mt-4 flex items-center justify-between border-t border-brand-200/10 pt-4 text-sm">
      <span class="flex items-center gap-3">
        <Icon name="lucide:calendar-days" class="h-5 w-5 text-brand-200/80" />
        Joined
      </span>
      <span class="text-brand-200/80">{{ joined }}</span>
    </div>
  </section>
</template>