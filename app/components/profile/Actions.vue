<script setup lang="ts">
defineEmits<{
  chat: []
  'voice-call': []
  'video-call': []
}>()
</script>

<template>
  <section class="panel grid grid-cols-3 gap-2 p-2 lg:gap-3 lg:p-3">
    <button
      type="button"
      class="flex flex-col items-center justify-center gap-1 rounded-xl bg-brand-700 py-3 text-sm
             font-semibold text-white shadow-card transition hover:bg-brand-500 active:scale-95"
      @click="$emit('chat')"
    >
      <Icon name="lucide:message-circle" class="h-5 w-5" />
      Chat
    </button>

    <button
      type="button"
      class="flex flex-col items-center justify-center gap-1 rounded-xl bg-brand-700/40 py-3
             text-sm font-semibold text-brand-50 ring-1 ring-brand-200/15 transition
             hover:bg-brand-700/60 active:scale-95"
      @click="$emit('voice-call')"
    >
      <Icon name="lucide:phone" class="h-5 w-5" />
      Voice call
    </button>

    <button
      type="button"
      class="flex flex-col items-center justify-center gap-1 rounded-xl bg-brand-700/40 py-3
             text-sm font-semibold text-brand-50 ring-1 ring-brand-200/15 transition
             hover:bg-brand-700/60 active:scale-95"
      @click="$emit('video-call')"
    >
      <Icon name="lucide:video" class="h-5 w-5" />
      Video call
    </button>
  </section>
</template>