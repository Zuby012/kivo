<script setup lang="ts">
definePageMeta({ middleware: 'auth' })
useHead({ title: 'Profile · Kivo' })

const { user, isVerified, logout } = useAuth()
const api = useApi()
const router = useRouter()

const followersCount = ref<number | undefined>()
const followingCount = ref<number | undefined>()
const postsCount = ref<number | undefined>()

onMounted(async () => {
  if (!user.value) return
  try {
    const p = await api<{ followers_count?: number; following_count?: number; posts_count?: number }>(
      `/api/user/${user.value.id}`,
    )
    followersCount.value = p.followers_count
    followingCount.value = p.following_count
    postsCount.value = p.posts_count
  } catch (e) {
    // non-fatal: header falls back to "—"
    console.warn('[profile] could not fetch counts', e)
  }
})

const joined = computed(() =>
  user.value
    ? new Date(user.value.created_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    : '',
)

function goBack() {
  if (window.history.length > 1) router.back()
  else navigateTo('/')
}

async function onLogout() {
  await logout()
  await navigateTo('/login')
}
</script>

<template>
  <div class="space-y-4">
    <!-- mobile page header: always visible -->
    <header class="relative flex items-center justify-between py-2 lg:hidden">
      <button
        type="button"
        aria-label="Go back"
        class="grid h-10 w-10 place-items-center rounded-full transition hover:bg-brand-700/30"
        @click="goBack"
      >
        <Icon name="lucide:chevron-left" class="h-6 w-6" />
      </button>
      <h1 class="pointer-events-none absolute inset-x-0 text-center text-lg font-bold">Profile</h1>
      <button
        type="button"
        aria-label="More options"
        class="grid h-10 w-10 place-items-center rounded-full transition hover:bg-brand-700/30"
      >
        <Icon name="lucide:ellipsis-vertical" class="h-6 w-6" />
      </button>
    </header>

    <AuthGate>
      <template #skeleton><SkeletonProfile /></template>

      <div v-if="user" class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6">
        <div class="space-y-4">
          <ProfileHeader
            :user="user"
            :verified="isVerified"
            :online="true"
            :editable="true"
            :posts="postsCount"
            :followers="followersCount"
            :following="followingCount"
          />
          <ProfileAbout :about="user.about" :joined="joined" :editable="true" class="hidden lg:block" />
        </div>

        <ProfileOptions title="Account Options" @logout="onLogout" />

        <ProfileSafetyTip class="lg:col-span-2" />
      </div>
    </AuthGate>
  </div>
</template>