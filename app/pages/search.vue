<script setup lang="ts">
interface SearchUser {
  id: number | string
  username: string
  nickname?: string | null
  first_name?: string | null
  last_name?: string | null
  image?: string | null
  phone?: string | null
}

definePageMeta({ middleware: 'auth' })
useHead({ title: 'Search · Kivo' })

const api = useApi()
const { user: me } = useAuth()
const router = useRouter()

const query = ref('')
const results = ref<SearchUser[]>([])
const loading = ref(false)
const error = ref('')
const searched = ref(false)
const searchEl = ref<HTMLInputElement>()

let debounceTimer: ReturnType<typeof setTimeout> | undefined
let lastQuery = ''
let requestSeq = 0

function extractUsers(res: any): SearchUser[] {
  if (Array.isArray(res)) return res
  if (Array.isArray(res?.users)) return res.users
  if (Array.isArray(res?.results)) return res.results
  if (Array.isArray(res?.data)) return res.data
  if (Array.isArray(res?.items)) return res.items
  return []
}

async function runSearch(q: string) {
  const trimmed = q.trim()
  if (!trimmed) {
    results.value = []
    error.value = ''
    searched.value = false
    loading.value = false
    lastQuery = ''
    return
  }
  if (trimmed === lastQuery) return
  lastQuery = trimmed
  loading.value = true
  error.value = ''
  const seq = ++requestSeq
  try {
    const res = await api<any>('/api/user/search/users', { query: { q: trimmed } })
    if (seq !== requestSeq) return // a newer request superseded this one
    results.value = extractUsers(res).filter(
      (u) => String(u.id) !== String(me.value?.id), // don't show yourself
    )
    searched.value = true
  } catch (e) {
    if (seq !== requestSeq) return
    error.value = apiErrorMessage(e, 'Could not search. Please try again.')
    results.value = []
    searched.value = true
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

watch(query, (q) => {
  clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => runSearch(q), 300)
})

onMounted(() => searchEl.value?.focus())
onBeforeUnmount(() => clearTimeout(debounceTimer))

function selectUser(u: SearchUser) {
  console.log('[search] navigating to profile', u.id, u.username)
  navigateTo(`/profile/${u.id}`)
}

function goBack() {
  if (window.history.length > 1) router.back()
  else navigateTo('/')
}
</script>

<template>
  <div class="flex h-[calc(100dvh-7rem)] flex-col lg:h-[calc(100dvh-6.5rem)]">
    <header class="flex items-center gap-3 pb-4">
      <button
        type="button"
        aria-label="Go back"
        class="grid h-11 w-11 shrink-0 place-items-center rounded-full transition hover:bg-brand-700/30"
        @click="goBack"
      >
        <Icon name="lucide:chevron-left" class="h-6 w-6" />
      </button>

      <label class="relative flex-1">
        <span class="sr-only">Search users by username or phone</span>
        <Icon
          name="lucide:search"
          class="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-brand-200/60"
        />
        <input
          ref="searchEl"
          v-model="query"
          type="search"
          placeholder="Search by username or phone..."
          autocomplete="off"
          class="w-full rounded-2xl bg-brand-700/25 py-3 pl-12 pr-4 text-brand-50 outline-none
                 ring-1 ring-brand-200/10 placeholder:text-brand-200/50 focus:ring-2 focus:ring-brand-400"
        />
      </label>
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto">
      <p v-if="!query.trim()" class="mt-10 text-center text-sm text-brand-200/70">
        Type a username or phone number to find people.
      </p>

      <div v-else-if="loading" role="status" aria-busy="true" class="space-y-1">
        <span class="sr-only">Searching…</span>
        <SkeletonChatRow v-for="n in 4" :key="n" :i="n" />
      </div>

      <div
        v-else-if="error"
        role="alert"
        class="mx-2 mt-6 flex flex-col items-center gap-3 rounded-2xl bg-red-500/10 px-5 py-8
               text-center ring-1 ring-red-400/20"
      >
        <Icon name="lucide:triangle-alert" class="h-8 w-8 text-red-300" />
        <p class="font-semibold">{{ error }}</p>
        <button type="button" class="btn-primary" @click="runSearch(query)">Try again</button>
      </div>

      <p
        v-else-if="searched && !results.length"
        class="mt-10 text-center text-sm text-brand-200/70"
      >
        No users found for "{{ query.trim() }}".
      </p>

      <ul v-else-if="results.length" class="space-y-1">
        <li v-for="u in results" :key="u.id">
          <button
            type="button"
            class="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition hover:bg-brand-700/25"
            @click="selectUser(u)"
          >
            <UiAvatar :src="u.image" :name="displayName(u)" class="h-12 w-12 text-lg" />
            <div class="min-w-0 flex-1">
              <p class="truncate font-semibold">{{ displayName(u) }}</p>
              <p class="truncate text-sm text-brand-200/70">@{{ u.username }}</p>
              <p v-if="u.phone" class="truncate text-xs text-brand-200/50">{{ u.phone }}</p>
            </div>
            <Icon name="lucide:chevron-right" class="h-5 w-5 text-brand-200/60" />
          </button>
        </li>
      </ul>
    </div>
  </div>
</template>