<script setup lang="ts">
import type { ChatFilter } from '~/types/chat'

defineProps<{ unread: number }>()
const model = defineModel<ChatFilter>({ default: 'all' })

const tabs: { key: ChatFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'groups', label: 'Groups' },
  { key: 'direct', label: 'Direct' },
]
</script>

<template>
  <div class="flex gap-2 overflow-x-auto py-3 [scrollbar-width:none]" role="group" aria-label="Filter chats">
    <button
      v-for="t in tabs"
      :key="t.key"
      type="button"
      :aria-pressed="model === t.key"
      class="flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-medium ring-1 transition"
      :class="
        model === t.key
          ? 'bg-brand-200 text-brand-900 ring-brand-200'
          : 'bg-brand-700/30 text-brand-50 ring-brand-200/10 hover:bg-brand-700/50'
      "
      @click="model = t.key"
    >
      {{ t.label }}
      <span
        v-if="t.key === 'unread' && unread"
        class="grid h-5 min-w-5 place-items-center rounded-full bg-brand-400 px-1 text-[11px] font-bold text-brand-900"
      >
        {{ unread }}
      </span>
    </button>
  </div>
</template>