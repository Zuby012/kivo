<script setup lang="ts">
import type { Chat } from '~/types/chat'

const props = defineProps<{ chat: Chat; active?: boolean }>()

const { user } = useAuth()
const typing = useTyping()
const presence = usePresence()

const isOnline = computed(() => presence.isOnline(props.chat.remote_id))
const isTyping = computed(() => typing.isTyping(props.chat.id))
const time = computed(() => formatChatTime(props.chat.last_message_at))

const isOwnLast = computed(
  () =>
    !!user.value &&
    props.chat.last_message_sender_id != null &&
    String(props.chat.last_message_sender_id) === String(user.value.id),
)

const statusDotClass = computed(() => {
  if (!isOwnLast.value) return ''
  switch (props.chat.last_message_status) {
    case 'sent':      return 'bg-yellow-200'
    case 'delivered': return 'bg-orange-400'
    case 'viewed':    return 'bg-green-500'
    default:          return ''
  }
})

const statusLabel = computed(() => {
  if (!isOwnLast.value) return ''
  switch (props.chat.last_message_status) {
    case 'sent':      return 'Sent'
    case 'delivered': return 'Delivered'
    case 'viewed':    return 'Viewed'
    default:          return ''
  }
})
</script>

<template>
  <button
    type="button"
    class="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition hover:bg-brand-700/25"
    :class="active && 'bg-brand-700/40 ring-1 ring-brand-400/20'"
    :aria-current="active ? 'true' : undefined"
  >
    <UiAvatar :src="chat.image" :name="chat.name" :online="isOnline" class="h-12 w-12 text-lg" />

    <div class="min-w-0 flex-1">
      <p class="truncate font-semibold">{{ chat.name }}</p>
      <p class="flex items-center gap-1.5 text-sm text-brand-200/70">
        <span
          v-if="statusDotClass"
          :class="statusDotClass"
          role="img"
          :aria-label="statusLabel"
          class="inline-block h-2 w-2 shrink-0 rounded-full"
        />
        <span class="truncate">
          <template v-if="isTyping">
            <ChatTypingIndicator class="text-brand-400" />
          </template>
          <template v-else-if="chat.last_message">
            <span v-if="isOwnLast" class="italic">You: {{ chat.last_message }}</span>
            <span v-else>{{ chat.last_message }}</span>
          </template>
          <span v-else>No messages yet</span>
        </span>
      </p>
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