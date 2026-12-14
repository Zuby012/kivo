<script setup lang="ts">
import type { Chat } from '~/types/chat'

const props = defineProps<{ chat: Chat; active?: boolean }>()
const time = computed(() => formatChatTime(props.chat.last_message_at))
</script>

<template>
  <button
    type="button"
    class="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition hover:bg-brand-700/25"
    :class="active && 'bg-brand-700/40 ring-1 ring-brand-400/20'"
    :aria-current="active ? 'true' : undefined"
  >
    <UiAvatar :src="chat.image" :name="chat.name" :online="chat.online" class="h-12 w-12 text-lg" />

    <div class="min-w-0 flex-1">
      <p class="truncate font-semibold">{{ chat.name }}</p>
      <p class="truncate text-sm text-brand-200/70">{{ chat.last_message ?? 'No messages yet' }}</p>
    </div>

    <div class="flex shrink-0 flex-col items-end gap-1.5">
      <span class="text-xs text-brand-200/70">{{ time }}</span>
      <span
        v-if="chat.unread_count"
        class="grid h-5 min-w-5 place-items-center rounded-full bg-brand-400 px-1.5 text-[11px] font-bold text-brand-900"
      >
        {{ chat.unread_count }}
      </span>
    </div>
  </button>
</template>