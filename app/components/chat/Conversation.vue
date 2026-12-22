<script setup lang="ts">
import type { Chat, Message } from '~/types/chat'
import { formatDayLabel } from '~/utils/chat'

const props = defineProps<{
  chat?: Chat | null
  messages: Message[]
  loading?: boolean
  error?: boolean
  meId?: number
  canSend?: boolean
  typing?: boolean
}>()

const emit = defineEmits<{
  back: []
  retry: []
  send: [text: string]
  'send-voice': [payload: { blob: Blob; durationMs: number }]
  'retry-message': [message: Message]
  'typing-start': []
  'typing-stop': []
}>()

const voice = useVoiceCall()
const presence = usePresence()

const isOnline = computed(() => presence.isOnline(props.chat?.remote_id))

const scroller = ref<HTMLElement>()

// Keep the newest message in view
watch(
  () => [props.chat?.id, props.messages.length, props.loading],
  () => nextTick(() => scroller.value?.scrollTo({ top: scroller.value.scrollHeight })),
  { flush: 'post' },
)

// Attach a day label to the first message of each day; null for the rest.
const messagesWithDays = computed(() => {
  const result: { message: Message; dayLabel: string | null }[] = []
  let lastKey = ''
  for (const m of props.messages) {
    const d = new Date(m.created_at)
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
    if (key !== lastKey) {
      result.push({ message: m, dayLabel: formatDayLabel(m.created_at) })
      lastKey = key
    } else {
      result.push({ message: m, dayLabel: null })
    }
  }
  return result
})

const iconBtn =
  'grid h-10 w-10 place-items-center rounded-full bg-brand-700/40 text-brand-400 transition hover:bg-brand-700/60 lg:h-11 lg:w-11'

function callVoice() {
  if (!props.chat || props.chat.kind !== 'direct') return
  void voice.startCall(String(props.chat.remote_id))
}

function callVideo() {
  if (!props.chat || props.chat.kind !== 'direct') return
  void voice.startCall(String(props.chat.remote_id), true)
}
</script>

<template>
  <section class="panel flex min-w-0 flex-1 flex-col overflow-hidden">
    <template v-if="chat">
      <header
        class="flex items-center gap-3 border-b border-brand-200/10 px-4 py-3
               pt-[max(0.75rem,env(safe-area-inset-top))] lg:px-6 lg:py-4"
      >
        <button
          type="button"
          aria-label="Back to chats"
          class="grid h-10 w-10 place-items-center rounded-full transition hover:bg-brand-700/30 lg:hidden"
          @click="emit('back')"
        >
          <Icon name="lucide:chevron-left" class="h-6 w-6" />
        </button>

        <NuxtLink
          v-if="chat.kind === 'direct'"
          :to="`/profile/${chat.remote_id}`"
          class="-mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1 transition hover:bg-brand-700/20"
        >
          <UiAvatar :src="chat.image" :name="chat.name" class="h-11 w-11 text-lg lg:h-12 lg:w-12" />
          <div class="min-w-0 flex-1">
            <p class="truncate font-semibold lg:text-lg">{{ chat.name }}</p>
            <p v-if="typing" class="flex items-center gap-1.5 text-sm text-brand-400">
              <ChatTypingIndicator />
            </p>
            <p v-else-if="isOnline" class="flex items-center gap-1.5 text-sm text-brand-200/80">
              <span class="h-2 w-2 rounded-full bg-green-500" />
              Online
            </p>
          </div>
        </NuxtLink>

        <div v-else class="-mx-2 flex min-w-0 flex-1 items-center gap-3 px-2 py-1">
          <UiAvatar :src="chat.image" :name="chat.name" class="h-11 w-11 text-lg lg:h-12 lg:w-12" />
          <div class="min-w-0 flex-1">
            <p class="truncate font-semibold lg:text-lg">{{ chat.name }}</p>
            <p v-if="typing" class="flex items-center gap-1.5 text-sm text-brand-400">
              <ChatTypingIndicator />
            </p>
          </div>
        </div>

        <div class="flex gap-2 lg:gap-3">
          <button
            v-if="chat.kind === 'direct'"
            type="button"
            aria-label="Voice call"
            :class="iconBtn"
            @click="callVoice"
          >
            <Icon name="lucide:phone" class="h-5 w-5" />
          </button>
          <button
            v-if="chat.kind === 'direct'"
            type="button"
            aria-label="Video call"
            :class="iconBtn"
            @click="callVideo"
          >
            <Icon name="lucide:video" class="h-5 w-5" />
          </button>
          <button type="button" aria-label="More options" :class="iconBtn"><Icon name="lucide:ellipsis-vertical" class="h-5 w-5" /></button>
        </div>
      </header>

      <div ref="scroller" class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 lg:p-6">
        <template v-if="loading">
          <SkeletonBlock class="h-12 w-48 rounded-2xl" />
          <SkeletonBlock class="h-12 w-64 self-end rounded-2xl" />
          <SkeletonBlock class="h-12 w-40 rounded-2xl" />
        </template>

        <div v-else-if="error" role="alert" class="m-auto flex flex-col items-center gap-3 text-center">
          <p class="font-semibold">Couldn't load this conversation</p>
          <button type="button" class="btn-primary" @click="emit('retry')">Try again</button>
        </div>

        <p v-else-if="!messages.length" class="m-auto text-sm text-brand-200/70">
          No messages yet. Say hello!
        </p>

        <template v-else>
          <template v-for="item in messagesWithDays" :key="item.message.id">
            <p
              v-if="item.dayLabel"
              class="mx-auto text-[11px] font-medium tracking-wide text-brand-200/40"
            >
              {{ item.dayLabel }}
            </p>
            <ChatMessage
              :message="item.message"
              :mine="item.message.sender_id === meId"
              @retry="emit('retry-message', item.message)"
            />
          </template>
        </template>
      </div>

      <ChatComposer
        :disabled="!canSend"
        @send="emit('send', $event)"
        @send-voice="emit('send-voice', $event)"
        @typing-start="emit('typing-start')"
        @typing-stop="emit('typing-stop')"
      />
    </template>
  </section>
</template>