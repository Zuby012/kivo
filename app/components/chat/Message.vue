<script setup lang="ts">
import type { Message } from '~/types/chat'

const props = defineProps<{ message: Message; mine?: boolean }>()
defineEmits<{ retry: [] }>()

const time = computed(() =>
  new Date(props.message.created_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }),
)

const statusDotClass = computed(() => {
  switch (props.message.status) {
    case 'sent':      return 'bg-yellow-200'
    case 'delivered': return 'bg-orange-400'
    case 'viewed':    return 'bg-green-500'
    default:          return ''
  }
})
const statusLabel = computed(() => {
  switch (props.message.status) {
    case 'sent':      return 'Sent'
    case 'delivered': return 'Delivered'
    case 'viewed':    return 'Viewed'
    default:          return ''
  }
})
</script>

<template>
  <div class="flex" :class="mine ? 'justify-end' : 'justify-start'">
    <div
      class="max-w-[80%] rounded-2xl px-4 py-2.5 lg:max-w-[70%]"
      :class="
        mine
          ? 'rounded-br-md bg-brand-700 text-white'
          : 'rounded-bl-md bg-brand-900/70 text-brand-50 ring-1 ring-brand-200/10'
      "
    >
      <img
        v-if="message.image_url"
        :src="message.image_url"
        alt="Photo"
        loading="lazy"
        class="mb-2 max-h-64 w-full rounded-xl object-cover"
      />
      <ChatVoiceNotePlayer
        v-if="message.audio_mime"
        :message-id="message.id"
        :duration-ms="message.audio_duration_ms ?? 0"
        :mine="mine"
        class="min-w-[200px] lg:min-w-[260px]"
      />
      <p v-else-if="message.body" class="whitespace-pre-wrap break-words">{{ message.body }}</p>

      <div
        class="mt-1 flex items-center justify-end gap-2 text-[11px]"
        :class="mine ? 'text-white/75' : 'text-brand-200/70'"
      >
        <span v-if="mine && message.status === 'sending'">Sending…</span>
        <button
          v-else-if="mine && message.status === 'failed'"
          type="button"
          class="font-semibold text-red-200 underline"
          @click="$emit('retry')"
        >
          Not sent · Retry
        </button>
        <span
          v-else-if="mine && statusDotClass"
          :class="statusDotClass"
          role="img"
          :aria-label="statusLabel"
          class="inline-block h-2 w-2 rounded-full"
        />
        {{ time }}
      </div>
    </div>
  </div>
</template>