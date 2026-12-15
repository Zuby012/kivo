<script setup lang="ts">
import type { Chat } from '~/types/chat'

definePageMeta({ middleware: 'auth' })
useHead({ title: 'Chats · Kivo' })

const { user } = useAuth()
const store = useChatStore()
const messenger = useMessenger()
const isDesktop = useIsDesktop()
const { chats, status, messages, messagesStatus } = store

// Read the chats from the local database (browser only)
onMounted(() => {
  watch(
    () => user.value?.id,
    (id) => { if (id) store.load() },
    { immediate: true },
  )
})

const loading = computed(() => status.value === 'idle' || status.value === 'loading')

const listState = computed<'loading' | 'error' | 'empty' | 'ready'>(() => {
  if (status.value === 'error') return 'error'
  if (loading.value) return 'loading'
  return chats.value.length ? 'ready' : 'empty'
})

// Desktop opens the first chat, mobile only opens one when tapped
const activeId = ref<string | null>(null)
const mobileOpen = ref(false)

const activeChat = computed<Chat | undefined>(
  () =>
    chats.value.find((c) => c.id === activeId.value) ??
    (isDesktop.value ? chats.value[0] : undefined),
)

function selectChat(chat: Chat) {
  activeId.value = chat.id
  mobileOpen.value = true
}

// The chat that is actually on screen (loads its messages and marks it read)
const visibleChatId = computed(() =>
  isDesktop.value || mobileOpen.value ? (activeChat.value?.id ?? null) : null,
)
watch(visibleChatId, (id) => store.openChat(id), { immediate: true })

const list = ref<{ focusSearch: () => void } | null>(null)

async function onSend(text: string) {
  if (!activeChat.value) return
  try {
    await messenger.send(activeChat.value, text)
  } catch (e) {
    console.error('[chats] could not send message', e)
  }
}

function startNewChat() {
  navigateTo('/chats/new') // page still to be built; it can call store.createDirectChat(...)
}
</script>

<template>
  <AuthGate :loading="loading">
    <template #skeleton><SkeletonChats /></template>

    <div class="flex h-[calc(100dvh-7rem)] flex-col lg:h-[calc(100dvh-6.5rem)]">
      <!-- mobile header -->
      <header class="flex items-center justify-between pb-4 lg:hidden">
        <div class="flex items-center gap-3">
          <AppLogo class="h-9 w-9" />
          <h1 class="text-2xl font-bold tracking-tight">Kivo</h1>
        </div>
        <div class="flex gap-3">
          <button
            type="button"
            aria-label="Search chats"
            class="grid h-11 w-11 place-items-center rounded-full transition hover:bg-brand-700/30"
            @click="list?.focusSearch()"
          >
            <Icon name="lucide:search" class="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label="Start a new chat"
            class="grid h-11 w-11 place-items-center rounded-full bg-brand-400 text-brand-900 shadow-raised"
            @click="startNewChat"
          >
            <Icon name="lucide:plus" class="h-6 w-6" />
          </button>
        </div>
      </header>

      <div class="flex min-h-0 flex-1 gap-4">
        <section class="flex min-w-0 flex-1 flex-col lg:panel lg:w-80 lg:flex-none lg:overflow-hidden lg:pt-5 xl:w-96">
          <ChatList
            ref="list"
            :chats="chats"
            :state="listState"
            :active-id="isDesktop ? activeChat?.id : null"
            @select="selectChat"
            @retry="store.load()"
            @new-chat="startNewChat"
          />
        </section>

        <ChatConversation
          :chat="activeChat"
          :messages="messages"
          :loading="messagesStatus === 'loading'"
          :error="messagesStatus === 'error'"
          :me-id="user?.id"
          can-send
          :class="
            mobileOpen
              ? 'max-lg:fixed max-lg:inset-0 max-lg:z-50 max-lg:rounded-none max-lg:bg-brand-900'
              : 'max-lg:hidden'
          "
          @back="mobileOpen = false"
          @retry="store.openChat(visibleChatId)"
          @send="onSend"
          @retry-message="messenger.retry($event)"
        />
      </div>

      <button
        type="button"
        aria-label="Start a new chat"
        class="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] right-5 z-30 grid h-14 w-14
               place-items-center rounded-full bg-brand-500 text-white shadow-raised lg:hidden"
        @click="startNewChat"
      >
        <Icon name="lucide:square-pen" class="h-6 w-6" />
      </button>
    </div>
  </AuthGate>
</template>