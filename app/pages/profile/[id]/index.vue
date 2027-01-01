<script setup lang="ts">
interface PublicUser {
  id: string
  username: string
  nickname?: string | null
  first_name?: string | null
  last_name?: string | null
  image?: string | null
  bio?: string | null
  about?: string | null
  created_at?: string
  followers_count?: number
  following_count?: number
  is_following?: boolean
  is_self?: boolean
}

definePageMeta({ middleware: 'auth' })

const route = useRoute()
const router = useRouter()
const api = useApi()
const store = useChatStore()
const { user: me } = useAuth()
const presence = usePresence()
const voice = useVoiceCall()

const online = computed(() => presence.isOnline(userId.value))

/*const online = computed(() => {
  if (!profile.value) return false
  const chat = store.chats.value.find(
    (c) => c.kind === 'direct' && c.remote_id === userId.value,
  )
  return !!chat?.online
})*/

const userId = computed(() => String(route.params.id))
const isSelf = computed(() => profile.value?.is_self ?? false)

const profile = ref<PublicUser | null>(null)
const loading = ref(true)
const error = ref('')
const actionError = ref('')
const isFollowing = ref(false)
const followersCount = ref<number | undefined>()
const followingCount = ref<number | undefined>()
const followLoading = ref(false)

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
  loading.value = true
  error.value = ''
  actionError.value = ''
  try {
    profile.value = await api<PublicUser>(`/api/user/${userId.value}`)
    isFollowing.value = profile.value.is_following ?? false
    followersCount.value = profile.value.followers_count
    followingCount.value = profile.value.following_count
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
  if (!profile.value) return
  void voice.startCall(String(profile.value.id))
}

function onVideoCall() {
  if (!profile.value) return
  void voice.startCall(String(profile.value.id), true)
}

async function onFollow() {
  if (!profile.value || followLoading.value) return
  const prevFollowing = isFollowing.value
  const prevCount = followersCount.value

  // optimistic
  isFollowing.value = true
  if (followersCount.value !== undefined) followersCount.value++

  followLoading.value = true
  actionError.value = ''
  try {
    const res = await api<{ is_following: boolean; followers_count: number }>(
      `/api/follow/${userId.value}`,
      { method: 'POST' },
    )
    // reconcile — backend values are authoritative (handles races, double-taps)
    isFollowing.value = res.is_following
    followersCount.value = res.followers_count
  } catch (e) {
    // revert — the optimistic flip did not happen
    isFollowing.value = prevFollowing
    followersCount.value = prevCount
    actionError.value = apiErrorMessage(e, 'Could not follow. Please try again.')
  } finally {
    followLoading.value = false
  }
}

async function onUnfollow() {
  if (!profile.value || followLoading.value) return
  const prevFollowing = isFollowing.value
  const prevCount = followersCount.value

  // optimistic
  isFollowing.value = false
  if (followersCount.value !== undefined) followersCount.value--

  followLoading.value = true
  actionError.value = ''
  try {
    const res = await api<{ is_following: boolean; followers_count: number }>(
      `/api/follow/${userId.value}`,
      { method: 'DELETE' },
    )
    isFollowing.value = res.is_following
    followersCount.value = res.followers_count
  } catch (e) {
    isFollowing.value = prevFollowing
    followersCount.value = prevCount
    actionError.value = apiErrorMessage(e, 'Could not unfollow. Please try again.')
  } finally {
    followLoading.value = false
  }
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
          <ProfileHeader
            :user="profile"
            :online="online"
            :editable="isSelf"
            :followers="followersCount"
            :following="followingCount"
          />
          <ProfileAbout :about="profile.about" :joined="joined" :editable="isSelf" class="hidden lg:block" />

          <template v-if="!isSelf">
            <ProfileFollowButton
              :is-following="isFollowing"
              :loading="followLoading"
              @follow="onFollow"
              @unfollow="onUnfollow"
            />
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