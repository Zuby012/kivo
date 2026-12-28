<script setup lang="ts">
import type { RegisterPayload } from '~/composables/useAuth'

defineProps<{ loading?: boolean; error?: string }>()
const emit = defineEmits<{ submit: [payload: RegisterPayload] }>()

const api = useApi()

const form = reactive({
  username: '',
  nickname: '',
  first_name: '',
  last_name: '',
  email: '',
  phone: '',
  date_of_birth: '',
  password: '',
})
const confirmPassword = ref('') // UI-only, never submitted
const localError = ref('')
const formEl = ref<HTMLFormElement>()
const today = new Date().toISOString().slice(0, 10)

// A field becomes "touched" on its first change; from then on its error updates live
const touched = reactive<Record<string, boolean>>({})
for (const key of Object.keys(form)) {
  watch(() => form[key as keyof typeof form], () => { touched[key] = true })
}
watch(confirmPassword, () => { touched.confirm = true })

const passwordOk = computed(() => passwordRules.every((r) => r.test(form.password)))

const errors = computed<Record<string, string>>(() => ({
  username: validateUsername(form.username),
  first_name: validateName(form.first_name),
  last_name: validateName(form.last_name),
  email: validateEmail(form.email),
  phone: validatePhone(form.phone),
  password: passwordOk.value ? '' : 'Password does not meet the requirements',
  confirm: confirmPassword.value === form.password ? '' : 'Passwords do not match',
}))

const shown = (key: string) => (touched[key] ? errors.value[key] ?? '' : '')

// Empty optional fields become undefined, so they're left out of the JSON
const opt = (v: string) => v.trim() || undefined

// ---------- Username availability check ----------

type UsernameStatus = 'idle' | 'checking' | 'valid' | 'taken'
const usernameStatus = ref<UsernameStatus>('idle')

const USERNAME_DEBOUNCE_MS = 2000
let usernameDebounceTimer: ReturnType<typeof setTimeout> | undefined
let usernameCheckSeq = 0 // cancels stale responses when the user keeps typing

async function runUsernameCheck() {
  const seq = ++usernameCheckSeq
  const name = form.username.trim()

  // Empty or client-invalid: no API call. The specific client-side error
  // (from `errors.username`) handles the feedback in that case.
  if (!name || validateUsername(name)) {
    usernameStatus.value = 'idle'
    return
  }

  usernameStatus.value = 'checking'
  try {
    const res = await $fetch<{ available: boolean }>('/api/auth/check-username', {
      query: { username: name },
    })
    if (seq !== usernameCheckSeq) return // stale
    usernameStatus.value = res.!available ? 'valid' : 'taken'
  } catch {
    if (seq !== usernameCheckSeq) return
    // Network error or backend rejection — treat as not verified.
    usernameStatus.value = 'taken'
  }
}

watch(
  () => form.username,
  (name) => {
    clearTimeout(usernameDebounceTimer)
    usernameCheckSeq++ // cancels any in-flight request

    const trimmed = name.trim()
    if (!trimmed || validateUsername(trimmed)) {
      // Empty or client-invalid — the specific field error handles feedback.
      usernameStatus.value = 'idle'
      return
    }

    // Client-valid input: show "checking" immediately, debounce the request.
    usernameStatus.value = 'checking'
    usernameDebounceTimer = setTimeout(() => { void runUsernameCheck() }, USERNAME_DEBOUNCE_MS)
  },
)

onBeforeUnmount(() => {
  clearTimeout(usernameDebounceTimer)
})

const usernameHintText = computed(() => {
  switch (usernameStatus.value) {
    case 'checking': return 'Checking for username validity...'
    case 'valid': return 'Username is valid'
    case 'taken': return 'username is taken or invalid'
    default: return ''
  }
})

const usernameHintClass = computed(() => {
  switch (usernameStatus.value) {
    case 'checking': return 'text-brand-200/70 lg:text-brand-700/70'
    case 'valid': return 'text-green-400 lg:text-green-700'
    case 'taken': return 'text-red-300 lg:text-red-600'
    default: return ''
  }
})

// ---------- Submit ----------

async function onSubmit() {
  localError.value = ''
  Object.keys(errors.value).forEach((k) => { touched[k] = true })

  const hasFieldErrors = Object.values(errors.value).some(Boolean)
  const noContact = !form.email.trim() && !form.phone.trim()
  if (noContact) localError.value = 'Enter an email address or a phone number'

  if (hasFieldErrors || noContact) {
    nextTick(() => formEl.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
    return
  }

  // If the username hasn't been verified yet (user hit submit before the
  // debounce finished, or the last check said "taken"), run the check now
  // before allowing the submit to proceed.
  if (usernameStatus.value !== 'valid') {
    clearTimeout(usernameDebounceTimer)
    await runUsernameCheck()
    if (usernameStatus.value !== 'valid') {
      await nextTick()
      formEl.value?.querySelector<HTMLInputElement>('input[autocomplete="username"]')?.focus()
      return
    }
  }

  emit('submit', {
    username: form.username.trim(),
    nickname: opt(form.nickname),
    first_name: opt(form.first_name),
    last_name: opt(form.last_name),
    email: opt(form.email),
    phone: form.phone.trim() ? normalizePhone(form.phone) : undefined,
    date_of_birth: opt(form.date_of_birth),
    password: form.password,
  })
}
</script>

<template>
  <form ref="formEl" class="space-y-4" novalidate @submit.prevent="onSubmit">
    <div>
      <AuthField
        v-model="form.username"
        label="Username"
        autocomplete="username"
        required
        :error="shown('username')"
      />
      <p
        v-if="usernameHintText"
        role="status"
        aria-live="polite"
        class="mt-1.5 px-2 text-xs"
        :class="usernameHintClass"
      >
        {{ usernameHintText }}
      </p>
    </div>

    <AuthField v-model="form.nickname" label="Nickname" autocomplete="nickname" optional />

    <div class="grid gap-4 sm:grid-cols-2">
      <AuthField
        v-model="form.first_name"
        label="First name"
        autocomplete="given-name"
        optional
        :error="shown('first_name')"
      />
      <AuthField
        v-model="form.last_name"
        label="Last name"
        autocomplete="family-name"
        optional
        :error="shown('last_name')"
      />
    </div>

    <div class="space-y-2">
      <AuthField
        v-model="form.email"
        type="email"
        label="Email"
        autocomplete="email"
        placeholder="you@example.com"
        :error="shown('email')"
      />
      <AuthField
        v-model="form.phone"
        type="tel"
        label="Phone"
        autocomplete="tel"
        inputmode="tel"
        placeholder="+243 123 456 789"
        :error="shown('phone')"
      />
      <p class="px-2 text-xs text-brand-200/60 lg:text-brand-700/60">
        Provide at least one: email or phone.
      </p>
    </div>

    <AuthField
      v-model="form.date_of_birth"
      type="date"
      label="Date of birth"
      autocomplete="bday"
      :max="today"
      optional
    />

    <div>
      <AuthField
        v-model="form.password"
        type="password"
        label="Password"
        autocomplete="new-password"
        required
        :invalid="touched.password && !passwordOk"
      />
      <AuthPasswordRules v-if="touched.password" :password="form.password" />
    </div>

    <AuthField
      v-model="confirmPassword"
      type="password"
      label="Confirm password"
      autocomplete="new-password"
      required
      :error="shown('confirm')"
    />

    <AuthErrorMessage v-if="localError || error" :message="localError || error || ''" />

    <button type="submit" :disabled="loading" class="pill-primary disabled:opacity-60">
      {{ loading ? 'Creating account…' : 'Create account' }}
    </button>
  </form>
</template>