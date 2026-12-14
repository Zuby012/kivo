<script setup lang="ts">
import type { Chat, ChatFilter } from '~/types/chat'

const props = defineProps<{
  chats: Chat[]
  state: 'loading' | 'error' | 'empty' | 'ready'
  activeId?: string | null
}>()

const emit = defineEmits<{
  select: [chat: Chat]
  retry: []
  'new-chat': []
}>()

const query = ref('')
const filter = ref<ChatFilter>('all')
const searchEl = ref<HTMLInputElement>()

const showTools = computed(() => props.chats.length > 0)
const unreadTotal = computed(() => props.chats.reduce((n, c) => n + c.unread_count, 0))

const visible = computed(() => {
  const q = query.value.trim().toLowerCase()
  return props.chats.filter((c) => {
    if (filter.value === 'unread' && c.unread_count === 0) return false
    if (filter.value === 'groups' && c.kind === 'direct') return false
    if (filter.value === 'direct' && c.kind !== 'direct') return false
    return !q || c.name.toLowerCase().includes(q) || (c.last_message ?? '').toLowerCase().includes(q)
  })
})

defineExpose({ focusSearch: () => searchEl.value?.focus() })
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <template v-if="showTools">
      <div class="px-1 lg:px-4">
        <label class="relative block">
          <span class="sr-only">Search chats</span>
          <Icon
            name="lucide:search"
            class="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-brand-200/60"
          />
          <input
            ref="searchEl"
            v-model="query"
            type="search"
            placeholder="Search chats..."
            class="w-full rounded-2xl bg-brand-700/25 py-3 pl-12 pr-4 text-brand-50 outline-none
                   ring-1 ring-brand-200/10 placeholder:text-brand-200/50 focus:ring-2 focus:ring-brand-400"
          />
        </label>
      </div>
      <ChatFilters v-model="filter" :unread="unreadTotal" class="px-1 lg:px-4" />
    </template>

    <div class="min-h-0 flex-1 overflow-y-auto px-1 pb-4 lg:px-2">
      <!-- loading (for example after pressing "Try again") -->
      <div v-if="state === 'loading'" class="space-y-1" role="status" aria-busy="true">
        <span class="sr-only">Loading chats…</span>
        <SkeletonChatRow v-for="n in 8" :key="n" :i="n" />
      </div>

      <!-- couldn't fetch: the message stays in the list section -->
      <div
        v-else-if="state === 'error'"
        role="alert"
        class="mx-2 mt-6 flex flex-col items-center gap-3 rounded-2xl bg-red-500/10 px-5 py-8
               text-center ring-1 ring-red-400/20"
      >
        <Icon name="lucide:triangle-alert" class="h-8 w-8 text-red-300" />
        <div>
          <p class="font-semibold">There was a problem fetching your chats</p>
          <p class="mt-1 text-sm text-brand-200/70">Check your connection and try again.</p>
        </div>
        <button type="button" class="btn-primary" @click="emit('retry')">Try again</button>
      </div>

      <!-- no chats yet -->
      <div v-else-if="state === 'empty'" class="mx-2 mt-6 flex flex-col items-center gap-4 px-5 py-10 text-center">
        <span class="grid h-16 w-16 place-items-center rounded-full bg-brand-700/40 ring-1 ring-brand-200/10">
          <Icon name="lucide:message-circle-plus" class="h-8 w-8 text-brand-400" />
        </span>
        <div>
          <p class="font-semibold">No chats yet</p>
          <p class="mt-1 text-sm text-brand-200/70">Start a conversation with someone.</p>
        </div>
        <button type="button" class="btn-primary gap-2" @click="emit('new-chat')">
          <Icon name="lucide:plus" class="h-5 w-5" />
          Start a new chat
        </button>
      </div>

      <!-- chats -->
      <template v-else>
        <p v-if="!visible.length" class="px-4 py-10 text-center text-sm text-brand-200/70">
          No chats match your search.
        </p>
        <ul v-else class="space-y-1">
          <li v-for="chat in visible" :key="chat.id">
            <ChatRow :chat="chat" :active="chat.id === activeId" @click="emit('select', chat)" />
          </li>
        </ul>
      </template>
    </div>
  </div>
</template>