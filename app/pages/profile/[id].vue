<script setup lang="ts">
interface PublicUser {
  id: number | string
  username: string
  nickname?: string | null
  first_name?: string | null
  last_name?: string | null
  image?: string | null
  bio?: string | null
  about?: string | null
  created_at?: string
}

definePageMeta({ middleware: 'auth' })

const route = useRoute()
const router = useRouter()
const api = useApi()
const store = useChatStore()
const { user: me } = useAuth()

const userId = computed(() => String(route.params.id))
const isSelf = computed(() => !!me.value && String(me.value.id) === userId.value)

const profile = ref<PublicUser | null>(null)
const loading = ref(true)
const error = ref('')
const actionError = ref('')

useHead(() => ({
  title: profile.value ? `${displayName(profile.value)} · Kivo` : 'Profile · Kivo',
}))

/*const verified = computed(
  () => !!profile.value && (!!profile.value.email_verified || !!profile.value.phone_verified),
)*/
const joined = computed(() =>
  profile.value?.created_at
    ? new Date(profile.value.created_at).toLocaleDateString(undefined, {
        month: 'long',
        year: 'numeric',
      })
    : '',
)

async function load() {
    console.log('[profile] loading user', userId.value)
  loading.value = true
  error.value = ''
  actionError.value = ''
  try {
    profile.value = await api<PublicUser>(`/api/user/${userId.value}`)
  } catch (e) {
    error.value = apiErrorMessage(e, 'Could not load this profile.')
    profile.value = null
  } finally {
    loading.value = false
  }
}

onMounted(load)
watch(userId, load)

function goBack() {
  if (window.history.length > 1) router.back()
  else navigateTo('/')
}

async function onChat() {
  actionError.value = ''
  if (!profile.value) return
  try {
    const chatId = await store.createDirectChat({
      remote_id: String(profile.value.id),
      name: displayName(profile.value),
      image: profile.value.image ?? null,
    })
    await navigateTo({ path: '/', query: { chat: chatId } })
  } catch (e) {
    actionError.value = apiErrorMessage(e, 'Could not start a chat. Please try again.')
  }
}

function onVoiceCall() {
  navigateTo(`/calls/voice/${userId.value}`)
}

function onVideoCall() {
  navigateTo(`/calls/video/${userId.value}`)
}
</script>

<template>
  <div class="space-y-4">
    <!-- mobile page header -->
    <header class="relative flex items-center justify-between py-2 lg:hidden">
      <button
        type="button"
        aria-label="Go back"
        class="grid h-10 w-10 place-items-center rounded-full transition hover:bg-brand-700/30"
        @click="goBack"
      >
        <Icon name="lucide:chevron-left" class="h-6 w-6" />
      </button>
      <h1 class="pointer-events-none absolute inset-x-0 truncate px-12 text-center text-lg font-bold">
        {{ profile ? displayName(profile) : 'Profile' }}
      </h1>
      <span class="w-10" />
    </header>

    <AuthGate :loading="loading">
      <template #skeleton><SkeletonProfile /></template>

      <div
        v-if="error"
        role="alert"
        class="panel flex flex-col items-center gap-3 px-5 py-10 text-center"
      >
        <Icon name="lucide:triangle-alert" class="h-8 w-8 text-red-300" />
        <p class="font-semibold">{{ error }}</p>
        <button type="button" class="btn-primary" @click="load">Try again</button>
      </div>

      <div v-else-if="profile" class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6">
        <div class="space-y-4">
          <ProfileHeader :user="profile" :verified="verified" />

          <template v-if="!isSelf">
            <ProfileActions
              @chat="onChat"
              @voice-call="onVoiceCall"
              @video-call="onVideoCall"
            />
            <p
              v-if="actionError"
              role="alert"
              class="rounded-2xl bg-red-500/15 px-4 py-2.5 text-center text-sm font-medium
                     text-red-200 ring-1 ring-red-400/30"
            >
              {{ actionError }}
            </p>
          </template>

          <ProfileAbout :about="profile.about" :joined="joined" class="hidden lg:block" />
        </div>
      </div>
    </AuthGate>
  </div>
</template>