<script setup lang="ts">
interface FollowItem {
  id: string
  username: string
  nickname?: string | null
  first_name?: string | null
  last_name?: string | null
  image?: string | null
  is_following: boolean
}

const props = defineProps<{
  userId: string
  mode: 'followers' | 'following'
}>()

const api = useApi()
const { user: me } = useAuth()

const items = ref<FollowItem[]>([])
const cursor = ref<string | undefined>(undefined)
const hasMore = ref(true)
const loading = ref(false)
const initialLoaded = ref(false)
const error = ref('')
const busy = reactive<Record<string, boolean>>({})
const sentinel = ref<HTMLElement | null>(null)
let observer: IntersectionObserver | undefined

const empty = computed(() => initialLoaded.value && items.value.length === 0 && !loading.value)

async function loadMore() {
  if (loading.value || !hasMore.value) return
  loading.value = true
  error.value = ''
  try {
    const res = await api<{
      followers?: FollowItem[]
      following?: FollowItem[]
      next_cursor?: string
    }>(`/api/user/${props.userId}/${props.mode}`, {
      query: {
        ...(cursor.value ? { cursor: cursor.value } : {}),
        limit: 20,
      },
    })
    const batch = props.mode === 'followers' ? res.followers ?? [] : res.following ?? []
    items.value.push(...batch)
    cursor.value = res.next_cursor
    hasMore.value = !!res.next_cursor
  } catch (e) {
    error.value = apiErrorMessage(e, 'Could not load. Please try again.')
  } finally {
    loading.value = false
    initialLoaded.value = true
  }
}

async function toggleFollow(item: FollowItem) {
  const key = String(item.id)
  if (busy[key]) return

  const wasFollowing = item.is_following
  const targetFollowing = !wasFollowing

  // optimistic
  item.is_following = targetFollowing
  busy[key] = true
  try {
    const method = targetFollowing ? 'POST' : 'DELETE'
    const res = await api<{ is_following: boolean; followers_count: number }>(
      `/api/follow/${key}`,
      { method },
    )
    if (props.mode === 'following' && !res.is_following) {
      // removed from "following" list — drop the row entirely (after success)
      items.value = items.value.filter((i) => String(i.id) !== key)
    } else {
      item.is_following = res.is_following
    }
  } catch (e) {
    item.is_following = wasFollowing
    console.error('[follow-list] toggle failed', e)
  } finally {
    busy[key] = false
  }
}

function reset() {
  items.value = []
  cursor.value = undefined
  hasMore.value = true
  error.value = ''
  initialLoaded.value = false
}

onMounted(async () => {
  await loadMore()
  if (!sentinel.value) return
  observer = new IntersectionObserver(
    (entries) => {
      if (entries[0]?.isIntersecting && hasMore.value && !loading.value) {
        void loadMore()
      }
    },
    { rootMargin: '200px' },
  )
  observer.observe(sentinel.value)
})

watch(() => [props.userId, props.mode], () => {
  reset()
  void loadMore()
})

onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div class="min-h-0 flex-1 overflow-y-auto">
    <!-- error on first load -->
    <div
      v-if="error && !items.length"
      role="alert"
      class="mx-auto mt-6 flex max-w-md flex-col items-center gap-3 rounded-2xl
             bg-red-500/10 px-5 py-8 text-center ring-1 ring-red-400/20"
    >
      <Icon name="lucide:triangle-alert" class="h-8 w-8 text-red-300" />
      <p class="font-semibold">{{ error }}</p>
      <button type="button" class="btn-primary" @click="loadMore">Try again</button>
    </div>

    <!-- loading skeleton (first load only) -->
    <div v-else-if="loading && !items.length" class="mx-auto mt-6 space-y-1">
      <div v-for="n in 5" :key="n" class="flex items-center gap-3 rounded-2xl px-3 py-3">
        <SkeletonBlock class="h-12 w-12 shrink-0 rounded-full" />
        <div class="min-w-0 flex-1 space-y-2">
          <SkeletonBlock class="h-4 w-32 rounded-md" />
          <SkeletonBlock class="h-3 w-24 rounded-md" />
        </div>
      </div>
    </div>

    <!-- empty -->
    <div v-else-if="empty" class="mx-auto mt-16 max-w-md text-center">
      <p class="text-brand-200/70">
        {{ mode === 'followers' ? 'No followers yet.' : 'Not following anyone yet.' }}
      </p>
    </div>

    <!-- list -->
    <ul v-else class="space-y-1">
      <li v-for="item in items" :key="item.id">
        <div class="flex items-center gap-3 rounded-2xl px-3 py-3 transition hover:bg-brand-700/25">
          <NuxtLink
            :to="`/profile/${item.id}`"
            class="flex min-w-0 flex-1 items-center gap-3"
          >
            <UiAvatar :src="item.image" :name="displayName(item)" class="h-12 w-12 text-lg" />
            <div class="min-w-0 flex-1">
              <p class="truncate font-semibold">{{ displayName(item) }}</p>
              <p class="truncate text-sm text-brand-200/70">@{{ item.username }}</p>
            </div>
          </NuxtLink>

          <button
            v-if="String(item.id) !== String(me?.id)"
            type="button"
            :disabled="busy[String(item.id)]"
            class="shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition
                   active:scale-95 disabled:opacity-60"
            :class="
              item.is_following
                ? 'bg-brand-700/40 text-brand-50 ring-1 ring-brand-200/15 hover:bg-brand-700/60'
                : 'bg-brand-400 text-brand-900 hover:bg-brand-200'
            "
            @click="toggleFollow(item)"
          >
            {{ item.is_following ? 'Following' : 'Follow' }}
          </button>
        </div>
      </li>
    </ul>

    <!-- sentinel + bottom status -->
    <div ref="sentinel" class="h-4" />
    <p v-if="loading && items.length" class="py-4 text-center text-sm text-brand-200/70">
      Loading more…
    </p>
    <button
      v-else-if="error && items.length"
      type="button"
      class="block w-full py-4 text-center text-sm text-red-300 hover:underline"
      @click="loadMore"
    >
      {{ error }} · Tap to retry
    </button>
  </div>
</template>