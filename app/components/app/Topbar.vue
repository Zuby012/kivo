<script setup lang="ts">
withDefaults(defineProps<{ unread?: number }>(), { unread: 0 })
</script>

<template>
  <header
    class="sticky top-0 z-30 hidden items-center justify-end gap-3 px-8 py-4 backdrop-blur lg:flex"
  >
    <label class="relative w-full max-w-md">
      <span class="sr-only">Search chats</span>
      <Icon
        name="lucide:search"
        class="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-brand-200/60"
      />
      <input
        type="search"
        placeholder="Search chats..."
        class="w-full rounded-full bg-brand-700/25 py-3 pl-12 pr-4 text-brand-50 outline-none
               ring-1 ring-brand-200/10 placeholder:text-brand-200/50 focus:ring-2 focus:ring-brand-400"
      />
    </label>

    <button
      type="button"
      aria-label="Notifications"
      class="relative grid h-11 w-11 place-items-center rounded-full bg-brand-700/25
             ring-1 ring-brand-200/10 transition hover:bg-brand-700/40"
    >
      <Icon name="lucide:bell" class="h-5 w-5" />
      <span
        v-if="unread"
        class="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-red-600
               px-1 text-[10px] font-bold text-white"
      >
        {{ unread }}
      </span>
    </button>
  </header>
</template>