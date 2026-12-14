<script setup lang="ts">
defineProps<{ disabled?: boolean }>()
const emit = defineEmits<{ send: [text: string] }>()

const text = ref('')

function submit() {
  const value = text.value.trim()
  if (!value) return
  emit('send', value)
  text.value = ''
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