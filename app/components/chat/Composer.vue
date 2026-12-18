<script setup lang="ts">
defineProps<{ disabled?: boolean }>()
const emit = defineEmits<{
  send: [text: string]
  'typing-start': []
  'typing-stop': []
}>()

const text = ref('')

const THROTTLE_MS = 2500
const STOP_DELAY_MS = 4000

let isTyping = false
let lastSentAt = 0
let stopTimer: ReturnType<typeof setTimeout> | undefined

function emitStop() {
  if (stopTimer) {
    clearTimeout(stopTimer)
    stopTimer = undefined
  }
  if (isTyping) {
    isTyping = false
    lastSentAt = 0
    emit('typing-stop')
  }
}

function onTextChange() {
  const hasText = text.value.trim().length > 0

  if (!hasText) {
    emitStop()
    return
  }

  // Leading-edge throttle: emit on the first keystroke, then at most one
  // per THROTTLE_MS while the user keeps typing. The recipient's 5s expiry
  // ensures the indicator stays lit between heartbeats.
  const now = Date.now()
  if (!isTyping || now - lastSentAt > THROTTLE_MS) {
    isTyping = true
    lastSentAt = now
    emit('typing-start')
  }

  // Trailing debounce: send stop 4s after the last keystroke.
  if (stopTimer) clearTimeout(stopTimer)
  stopTimer = setTimeout(emitStop, STOP_DELAY_MS)
}

watch(text, onTextChange)

onBeforeUnmount(emitStop)

function submit() {
  const value = text.value.trim()
  if (!value) return
  emit('send', value)
  text.value = '' // triggers watch → emitStop
}
</script>

<template>
  <form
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
    <button
      type="submit"
      aria-label="Send"
      :disabled="disabled || !text.trim()"
      class="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand-400 text-brand-900
             shadow-raised transition hover:bg-brand-200 disabled:opacity-50 lg:h-14 lg:w-14"
    >
      <Icon name="lucide:send" class="h-5 w-5" />
    </button>
  </form>
</template>