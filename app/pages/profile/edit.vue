<script setup lang="ts">
import type { User } from '~/composables/useAuth'

definePageMeta({ middleware: 'auth' })
useHead({ title: 'Edit profile · Kivo' })

const { user } = useAuth()
const api = useApi()
const router = useRouter()

// ---------- form state ----------

const form = reactive({
  username: '',
  nickname: '',
  first_name: '',
  last_name: '',
  bio: '',
  about: '',
  image: '',
  date_of_birth: '',
})

// Populate from current user whenever it loads. `immediate: true` covers both
// SSR (user=null → stays empty) and post-hydration (user set → populated).
watch(
  () => user.value,
  (u) => {
    if (!u) return
    form.username = u.username ?? ''
    form.nickname = u.nickname ?? ''
    form.first_name = u.first_name ?? ''
    form.last_name = u.last_name ?? ''
    form.bio = u.bio ?? ''
    form.about = u.about ?? ''
    form.image = u.image ?? ''
    form.date_of_birth = u.date_of_birth ? u.date_of_birth.slice(0, 10) : ''
  },
  { immediate: true },
)

// ---------- validation ----------

const touched = reactive<Record<string, boolean>>({})
for (const key of Object.keys(form)) {
  watch(() => form[key as keyof typeof form], () => { touched[key] = true })
}

// A 409 from the server marks this; cleared on next username change.
const usernameConflict = ref('')
watch(() => form.username, () => { usernameConflict.value = '' })

// Live availability check. 'idle' = not checked yet, 'checking' = in flight,
// 'valid' / 'taken' = result. The edit page's special case vs. register:
// if the user is keeping their own current username, availability is trivially
// true — don't even call the endpoint.
type UsernameStatus = '' | 'checking' | 'valid' | 'taken'
const usernameStatus = ref<UsernameStatus>('')
let usernameCheckSeq = 0
let usernameCheckTimer: ReturnType<typeof setTimeout> | undefined

async function checkUsernameAvailability(value: string) {
  const trimmed = value.trim()

  // Skip network call if the synchronous validator already rejects it
  // (empty, too short/long, bad chars, reserved list) — no point asking the
  // server about something we already know is invalid.
  if (validateUsername(trimmed) !== '') {
    usernameStatus.value = ''
    return
  }

  // Skipping the check when it's the user's own username — the backend
  // treats "same as current" as a no-op, so availability is trivially true.
  if (user.value && trimmed === user.value.username) {
    usernameStatus.value = 'valid'
    return
  }

  const seq = ++usernameCheckSeq
  usernameStatus.value = 'checking'
  try {
    const res = await api<{ available: boolean }>(
      `/api/user/check-username?username=${encodeURIComponent(trimmed)}`,
    )
    if (seq !== usernameCheckSeq) return // a newer request fired while we were waiting
    usernameStatus.value = res.available ? 'valid' : 'taken'
  } catch {
    if (seq !== usernameCheckSeq) return
    usernameStatus.value = ''   // network error — leave the field in a neutral state;
                                // submit-time 409 will still catch real conflicts
  }
}

watch(() => form.username, (v) => {
  if (usernameCheckTimer) clearTimeout(usernameCheckTimer)
  // Debounce — 350ms feels responsive but doesn't fire on every keystroke.
  usernameCheckTimer = setTimeout(() => {
    void checkUsernameAvailability(v)
  }, 350)
})

onBeforeUnmount(() => {
  if (usernameCheckTimer) clearTimeout(usernameCheckTimer)
})

const usernameAvailabilityError = computed(() => {
  if (usernameStatus.value === 'taken') return 'Username is taken'
  return ''
})

const errors = computed(() => ({
  username: usernameConflict.value || usernameAvailabilityError.value || validateUsername(form.username),
  nickname: validateNickname(form.nickname),
  first_name: validateName(form.first_name),
  last_name: validateName(form.last_name),
  bio: validateBio(form.bio),
  about: validateAbout(form.about),
  image: validateImage(form.image),
  date_of_birth: validateDateOfBirth(form.date_of_birth),
}))

const shown = (key: keyof typeof errors.value) =>
  touched[key] ? errors.value[key] ?? '' : ''

// ---------- cooldown ----------

const COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000 // 30 days

const cooldownUntil = computed<Date | null>(() => {
  const last = user.value?.last_profile_update
  if (!last) return null
  const t = new Date(last).getTime()
  if (Number.isNaN(t)) return null
  const until = t + COOLDOWN_MS
  if (until <= Date.now()) return null
  return new Date(until)
})

const inCooldown = computed(() => cooldownUntil.value !== null)

const cooldownUntilDisplay = computed(() => {
  if (!cooldownUntil.value) return ''
  return formatFriendlyDate(cooldownUntil.value.toISOString())
})

// ---------- submit ----------

const loading = ref(false)
const submitError = ref('')
const successMessage = ref('')

const today = new Date().toISOString().slice(0, 10)

async function onSubmit() {
  for (const key of Object.keys(form)) touched[key] = true

  if (Object.values(errors.value).some(Boolean)) return
  if (inCooldown.value) return

  loading.value = true
  submitError.value = ''
  successMessage.value = ''

  try {
    const res = await api<{ user: User }>('/api/user/me', {
      method: 'PATCH',
      body: {
        username: form.username.trim(),
        nickname: form.nickname.trim(),
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        // Bio/about: do NOT trim — preserve the user's intended whitespace
        bio: form.bio,
        about: form.about,
        image: form.image.trim(),
        date_of_birth: form.date_of_birth,
      },
    })

    if (res?.user) user.value = res.user

    successMessage.value = 'Profile updated'
    setTimeout(() => { void navigateTo('/profile') }, 1200)
  } catch (e: any) {
    const status = e?.response?.status ?? e?.statusCode
    const body = e?.data as { error?: string; next_available_at?: string } | undefined

    if (status === 409) {
      // Username taken — mark the field so the "Username is taken" message
      // shows live under the input.
      usernameConflict.value = 'Username is taken'
      touched.username = true
      submitError.value = ''
      return
    }

    if (status === 429) {
      // Backend says: too soon. Use its message; if it included
      // next_available_at, we could format it, but the banner below already
      // shows the cooldown date from `cooldownUntilDisplay` if the user object
      // has `last_profile_update`.
      const rawError = body?.error ?? 'You can only update your profile once every 30 days'
      submitError.value = humanizeIsoDates(rawError)
      return
    }

    submitError.value = apiErrorMessage(e, 'Could not update profile. Please try again.')
  } finally {
    loading.value = false
  }
}

// ---------- navigation ----------

function goBack() {
  if (window.history.length > 1) router.back()
  else navigateTo('/profile')
}

// Format an ISO 8601 timestamp as "DD - MM - YYYY" in local time.
// e.g. 2027-01-31T11:47:51.088Z → "31 - 01 - 2027" (in Africa/Lagos) or
// "30 - 01 - 2027" (in UTC-6) — the user sees their local date.
function formatFriendlyDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const year = d.getFullYear()
  return `${day} - ${month} - ${year}`
}

// Replace any embedded ISO 8601 timestamps in a string with friendly dates.
// The backend currently puts the timestamp in the error text itself
// ("... Next edit allowed at 2027-01-31T11:47:51.088Z"); this reformats it
// to "Next edit allowed at 31 - 01 - 2027" for display.
function humanizeIsoDates(text: string): string {
  return text.replace(
    /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?/g,
    (iso) => formatFriendlyDate(iso),
  )
}
</script>

<template>
  <div class="mx-auto max-w-2xl space-y-4">
        <!-- Header -->
        <header class="relative flex items-center justify-between py-2">
        <button
            type="button"
            aria-label="Go back"
            class="grid h-10 w-10 place-items-center rounded-full transition hover:bg-brand-700/30"
            @click="goBack"
        >
            <Icon name="lucide:chevron-left" class="h-6 w-6" />
        </button>
        <h1 class="pointer-events-none absolute inset-x-0 text-center text-lg font-bold">
            Edit profile
        </h1>
        <span class="w-10" />
        </header>

        <!-- 30-day rule reminder (always visible until a successful save) -->
        <div
        v-if="!successMessage"
        role="note"
        class="flex items-start gap-3 rounded-2xl bg-amber-500/10 px-4 py-3
                text-sm text-amber-200 ring-1 ring-amber-400/30"
        >
        <Icon name="lucide:alert-triangle" class="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
        <p>
            You can only edit your profile <strong>once every 30 days</strong>.
        </p>
        </div>

        <!-- Cooldown banner (hide the form completely while in cooldown) -->
        <div
        v-if="inCooldown && !successMessage"
        class="panel flex items-start gap-3 p-5"
        role="status"
        >
      <Icon name="lucide:clock" class="mt-0.5 h-5 w-5 shrink-0 text-brand-400" />
      <div>
        <p class="font-semibold">Profile update unavailable</p>
        <p class="mt-1 text-sm text-brand-200/70">
          You can edit your profile again on <strong>{{ cooldownUntilDisplay }}</strong>.
        </p>
      </div>
    </div>

    <!-- Success banner -->
    <div
      v-else-if="successMessage"
      class="panel flex items-center gap-3 p-5"
      role="status"
    >
      <Icon name="lucide:circle-check" class="h-5 w-5 shrink-0 text-green-400" />
      <p class="font-semibold">{{ successMessage }}</p>
    </div>

    <!-- Form -->
    <form
      v-else
      novalidate
      class="space-y-4"
      @submit.prevent="onSubmit"
    >
      <div class="panel space-y-4 p-5">
        <!-- Username -->
        <div>
          <label
            for="edit-username"
            class="mb-1.5 flex items-baseline justify-between px-2 text-sm font-medium text-brand-200/90"
          >
            Username
            <span
              v-if="usernameStatus === 'checking'"
              class="text-xs font-normal text-brand-200/60"
            >
              checking…
            </span>
            <span
              v-else-if="usernameStatus === 'valid' && !shown('username')"
              class="text-xs font-normal text-green-400"
            >
              available
            </span>
          </label>
          <input
            id="edit-username"
            v-model="form.username"
            type="text"
            autocomplete="username"
            maxlength="30"
            class="w-full rounded-xl border border-brand-200/15 bg-brand-700/25 px-4 py-3
                   text-brand-50 outline-none placeholder:text-brand-200/50
                   focus:border-brand-400 focus:ring-2 focus:ring-brand-400/30"
            :class="shown('username') && 'border-red-400! ring-2! ring-red-400/30!'"
          />
          <p v-if="shown('username')" class="mt-1.5 px-2 text-xs text-red-300">
            {{ shown('username') }}
          </p>
        </div>

        <!-- Nickname -->
        <div>
          <label
            for="edit-nickname"
            class="mb-1.5 flex items-baseline justify-between px-2 text-sm font-medium text-brand-200/90"
          >
            Nickname
            <span class="text-xs font-normal text-brand-200/50">Optional</span>
          </label>
          <input
            id="edit-nickname"
            v-model="form.nickname"
            type="text"
            autocomplete="nickname"
            maxlength="50"
            class="w-full rounded-xl border border-brand-200/15 bg-brand-700/25 px-4 py-3
                   text-brand-50 outline-none placeholder:text-brand-200/50
                   focus:border-brand-400 focus:ring-2 focus:ring-brand-400/30"
            :class="shown('nickname') && 'border-red-400! ring-2! ring-red-400/30!'"
          />
          <p v-if="shown('nickname')" class="mt-1.5 px-2 text-xs text-red-300">
            {{ shown('nickname') }}
          </p>
        </div>

        <!-- First name + Last name -->
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              for="edit-first-name"
              class="mb-1.5 flex items-baseline justify-between px-2 text-sm font-medium text-brand-200/90"
            >
              First name
              <span class="text-xs font-normal text-brand-200/50">Optional</span>
            </label>
            <input
              id="edit-first-name"
              v-model="form.first_name"
              type="text"
              autocomplete="given-name"
              maxlength="50"
              class="w-full rounded-xl border border-brand-200/15 bg-brand-700/25 px-4 py-3
                     text-brand-50 outline-none placeholder:text-brand-200/50
                     focus:border-brand-400 focus:ring-2 focus:ring-brand-400/30"
              :class="shown('first_name') && 'border-red-400! ring-2! ring-red-400/30!'"
            />
            <p v-if="shown('first_name')" class="mt-1.5 px-2 text-xs text-red-300">
              {{ shown('first_name') }}
            </p>
          </div>
          <div>
            <label
              for="edit-last-name"
              class="mb-1.5 flex items-baseline justify-between px-2 text-sm font-medium text-brand-200/90"
            >
              Last name
              <span class="text-xs font-normal text-brand-200/50">Optional</span>
            </label>
            <input
              id="edit-last-name"
              v-model="form.last_name"
              type="text"
              autocomplete="family-name"
              maxlength="50"
              class="w-full rounded-xl border border-brand-200/15 bg-brand-700/25 px-4 py-3
                     text-brand-50 outline-none placeholder:text-brand-200/50
                     focus:border-brand-400 focus:ring-2 focus:ring-brand-400/30"
              :class="shown('last_name') && 'border-red-400! ring-2! ring-red-400/30!'"
            />
            <p v-if="shown('last_name')" class="mt-1.5 px-2 text-xs text-red-300">
              {{ shown('last_name') }}
            </p>
          </div>
        </div>

        <!-- Date of birth -->
        <div>
          <label
            for="edit-dob"
            class="mb-1.5 flex items-baseline justify-between px-2 text-sm font-medium text-brand-200/90"
          >
            Date of birth
            <span class="text-xs font-normal text-brand-200/50">Optional</span>
          </label>
          <input
            id="edit-dob"
            v-model="form.date_of_birth"
            type="date"
            autocomplete="bday"
            :max="today"
            class="w-full rounded-xl border border-brand-200/15 bg-brand-700/25 px-4 py-3
                   text-brand-50 outline-none placeholder:text-brand-200/50
                   focus:border-brand-400 focus:ring-2 focus:ring-brand-400/30
                   [color-scheme:dark]"
            :class="shown('date_of_birth') && 'border-red-400! ring-2! ring-red-400/30!'"
          />
          <p v-if="shown('date_of_birth')" class="mt-1.5 px-2 text-xs text-red-300">
            {{ shown('date_of_birth') }}
          </p>
        </div>

        <!-- Profile image URL -->
        <div>
          <label
            for="edit-image"
            class="mb-1.5 flex items-baseline justify-between px-2 text-sm font-medium text-brand-200/90"
          >
            Profile image URL
            <span class="text-xs font-normal text-brand-200/50">Optional</span>
          </label>
          <input
            id="edit-image"
            v-model="form.image"
            type="url"
            autocomplete="url"
            placeholder="https://example.com/avatar.jpg"
            maxlength="500"
            class="w-full rounded-xl border border-brand-200/15 bg-brand-700/25 px-4 py-3
                   text-brand-50 outline-none placeholder:text-brand-200/50
                   focus:border-brand-400 focus:ring-2 focus:ring-brand-400/30"
            :class="shown('image') && 'border-red-400! ring-2! ring-red-400/30!'"
          />
          <p v-if="shown('image')" class="mt-1.5 px-2 text-xs text-red-300">
            {{ shown('image') }}
          </p>
        </div>

        <!-- Bio (textarea) -->
        <div>
          <label
            for="edit-bio"
            class="mb-1.5 flex items-baseline justify-between px-2 text-sm font-medium text-brand-200/90"
          >
            Bio
            <span class="text-xs font-normal text-brand-200/50">
              {{ form.bio.length }} / 500
            </span>
          </label>
          <textarea
            id="edit-bio"
            v-model="form.bio"
            rows="3"
            maxlength="500"
            placeholder="A short bio for your profile"
            class="w-full resize-y rounded-xl border border-brand-200/15 bg-brand-700/25 px-4 py-3
                   text-brand-50 outline-none placeholder:text-brand-200/50
                   focus:border-brand-400 focus:ring-2 focus:ring-brand-400/30"
            :class="shown('bio') && 'border-red-400! ring-2! ring-red-400/30!'"
          />
          <p v-if="shown('bio')" class="mt-1.5 px-2 text-xs text-red-300">
            {{ shown('bio') }}
          </p>
          <p v-else class="mt-1.5 px-2 text-xs text-brand-200/60">
            Your bio appears just below your username on your profile.
          </p>
        </div>

        <!-- About (larger textarea) -->
        <div>
          <label
            for="edit-about"
            class="mb-1.5 flex items-baseline justify-between px-2 text-sm font-medium text-brand-200/90"
          >
            About
            <span class="text-xs font-normal text-brand-200/50">
              {{ form.about.length }} / 2000
            </span>
          </label>
          <textarea
            id="edit-about"
            v-model="form.about"
            rows="6"
            maxlength="2000"
            placeholder="A longer text about you"
            class="w-full resize-y rounded-xl border border-brand-200/15 bg-brand-700/25 px-4 py-3
                   text-brand-50 outline-none placeholder:text-brand-200/50
                   focus:border-brand-400 focus:ring-2 focus:ring-brand-400/30"
            :class="shown('about') && 'border-red-400! ring-2! ring-red-400/30!'"
          />
          <p v-if="shown('about')" class="mt-1.5 px-2 text-xs text-red-300">
            {{ shown('about') }}
          </p>
        </div>
      </div>

      <!-- Submit error banner -->
      <p
        v-if="submitError"
        role="alert"
        class="rounded-2xl bg-red-500/15 px-4 py-2.5 text-center text-sm font-medium
               text-red-200 ring-1 ring-red-400/30"
      >
        {{ submitError }}
      </p>

      <!-- Submit -->
      <button
        type="submit"
        :disabled="loading"
        class="w-full rounded-full bg-brand-400 px-5 py-3 font-semibold text-brand-900
               shadow-raised transition active:scale-95 disabled:opacity-60"
      >
        {{ loading ? 'Saving…' : 'Save changes' }}
      </button>
    </form>
  </div>
</template>