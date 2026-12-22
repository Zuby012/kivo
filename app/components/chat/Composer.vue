<script setup lang="ts">
defineProps<{ disabled?: boolean }>()
const emit = defineEmits<{
  send: [text: string]
  'send-voice': [payload: { blob: Blob; durationMs: number }]
  'typing-start': []
  'typing-stop': []
}>()

const text = ref('')
const voice = useVoiceNote()

const THROTTLE_MS = 2500
const STOP_DELAY_MS = 4000

let isTyping = false
let lastSentAt = 0
let stopTimer: ReturnType<typeof setTimeout> | undefined

function emitStop() {
  if (stopTimer) { clearTimeout(stopTimer); stopTimer = undefined }
  if (isTyping) {
    isTyping = false
    lastSentAt = 0
    emit('typing-stop')
  }
}

function onTextChange() {
  if (voice.recording.value) return
  const hasText = text.value.trim().length > 0
  if (!hasText) { emitStop(); return }

  const now = Date.now()
  if (!isTyping || now - lastSentAt > THROTTLE_MS) {
    isTyping = true
    lastSentAt = now
    emit('typing-start')
  }
  if (stopTimer) clearTimeout(stopTimer)
  stopTimer = setTimeout(emitStop, STOP_DELAY_MS)
}

watch(text, onTextChange)
onBeforeUnmount(() => { emitStop(); voice.cancel() })

function submit() {
  const value = text.value.trim()
  if (!value) return
  emit('send', value)
  text.value = ''
}

// ---------- voice note ----------
const showRecordButton = computed(
  () => text.value.trim().length === 0 && !voice.recording.value,
)

async function onRecordButton() {
  try { await voice.start() } catch {}
}

async function onSendRecording() {
  const result = await voice.stop()
  if (result) emit('send-voice', result)
}

function onCancelRecording() {
  voice.cancel()
}

// Auto-stop at 60s → produce blob → emit automatically
watch(
  () => voice.consumeAutoStopped,
  () => {},
) // noop import so the composable ref is used
watch(
  () => voice.autoStopped.value,
  (val) => {
    if (!val) return
    const consumed = voice.consumeAutoStopped()
    if (consumed) emit('send-voice', consumed)
  },
)

const formattedDuration = computed(() => {
  const s = Math.floor(voice.elapsedMs.value / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
})
</script>

<template>
  <div
    v-if="voice.error.value"
    role="alert"
    class="mx-3 mb-2 flex items-center justify-between gap-2 rounded-2xl
          bg-red-500/15 px-4 py-2.5 text-sm font-medium text-red-200
          ring-1 ring-red-400/30"
  >
    <span>{{ voice.error.value }}</span>
    <button
      type="button"
      aria-label="Dismiss"
      class="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-red-500/30 hover:bg-red-500/50"
      @click="voice.error.value = ''"
    >
      <Icon name="lucide:x" class="h-4 w-4" />
    </button>
  </div>
  <!-- Recording mode -->
  <form
    v-if="voice.recording.value"
    class="flex items-center gap-3 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:p-5"
    @submit.prevent="onSendRecording"
  >
    <button
      type="button"
      aria-label="Cancel recording"
      class="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand-700/40
             text-brand-50 transition hover:bg-brand-700/60 lg:h-14 lg:w-14"
      @click="onCancelRecording"
    >
      <Icon name="lucide:x" class="h-5 w-5" />
    </button>

    <div
      class="flex h-12 min-w-0 flex-1 items-center justify-center gap-3 rounded-full
             bg-brand-700/25 px-5 text-brand-50 ring-1 ring-brand-200/10 lg:h-14"
    >
      <span class="h-2 w-2 animate-pulse rounded-full bg-red-500" />
      <span class="tabular-nums font-medium">{{ formattedDuration }}</span>
      <span class="text-sm text-brand-200/70">Recording…</span>
    </div>

    <button
      type="submit"
      aria-label="Send voice note"
      class="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand-400 text-brand-900
             shadow-raised transition hover:bg-brand-200 lg:h-14 lg:w-14"
    >
      <Icon name="lucide:send" class="h-5 w-5" />
    </button>
  </form>

  <!-- Normal mode -->
  <form
    v-else
    class="flex items-center gap-3 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:p-5"
    @submit.prevent="submit"
  >
    <input
      v-model="text"
      type="text"
      autocomplete="off"
      aria-label="Message"
      :disabled="disabled"
      :placeholder="disabled ? 'Sending is not available yet' : 'Type a message...'"
      class="h-12 min-w-0 flex-1 rounded-full bg-brand-700/25 px-5 text-brand-50 outline-none
             ring-1 ring-brand-200/10 placeholder:text-brand-200/50 focus:ring-2 focus:ring-brand-400
             disabled:opacity-60 lg:h-14"
    />

    <!-- Record button (empty input) -->
    <button
      v-if="showRecordButton"
      type="button"
      aria-label="Record voice note"
      :disabled="disabled"
      class="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand-400 text-brand-900
             shadow-raised transition hover:bg-brand-200 disabled:opacity-50 lg:h-14 lg:w-14"
      @click="onRecordButton"
    >
      <Icon name="lucide:mic" class="h-5 w-5" />
    </button>

    <!-- Send button (text present) -->
    <button
      v-else
      type="submit"
      aria-label="Send"
      :disabled="disabled"
      class="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand-400 text-brand-900
             shadow-raised transition hover:bg-brand-200 disabled:opacity-50 lg:h-14 lg:w-14"
    >
      <Icon name="lucide:send" class="h-5 w-5" />
    </button>
  </form>
</template>