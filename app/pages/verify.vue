<script setup lang="ts">
definePageMeta({ middleware: 'auth', allowUnverified: true, layout: 'plain' })

interface OtpSentResponse {
  message: string
  sent_to: string // masked
  expires_in: number // seconds the code stays valid
  resend_after: number // seconds until another code can be requested
}

// Assumed Axum routes: change these to match yours
const SEND_URL = '/api/otp/request' // POST, no body, returns OtpSentResponse
const VERIFY_URL = '/api/otp/verify' // POST { code }

const { refresh, isVerified, logout } = useAuth()
const api = useApi()
const { active: coolingDown, label: cooldownLabel, start: startCooldown } = useCountdown()

const otp = ref<{ focus: () => void } | null>(null)
const code = ref('')
const sentTo = ref('')
const expiresIn = ref(0)
const hasSent = ref(false)
const sending = ref(false)
const verifying = ref(false)
const error = ref('')

const expiresText = computed(() => {
  const minutes = Math.round(expiresIn.value / 60)
  if (minutes >= 1) return `${minutes} minute${minutes > 1 ? 's' : ''}`
  return `${expiresIn.value} seconds`
})

async function sendCode() {
  error.value = ''
  sending.value = true
  try {
    const res = await api<OtpSentResponse>(SEND_URL, { method: 'POST' })
    sentTo.value = res.sent_to
    expiresIn.value = res.expires_in
    hasSent.value = true
    code.value = ''
    startCooldown(res.resend_after) // button stays inactive until this hits 0
    await nextTick()
    otp.value?.focus()
  } catch (e: any) {
    // Asked too soon: if Axum says how long to wait, show that countdown
    const wait = e?.data?.resend_after
    if (typeof wait === 'number') startCooldown(wait)
    error.value = apiErrorMessage(e, 'Could not send a code. Please try again.')
  } finally {
    sending.value = false
  }
}

async function verify() {
  if (code.value.length !== 6 || verifying.value) return
  error.value = ''
  verifying.value = true
  try {
    await api(VERIFY_URL, { method: 'POST', body: { code: code.value } })
    await refresh() // picks up the new email_verified / phone_verified flags
    if (isVerified.value) await navigateTo('/')
    else error.value = 'Verification did not complete. Please try again.'
  } catch (e) {
    error.value = apiErrorMessage(e, 'Invalid or expired code.')
    code.value = ''
    await nextTick()
    otp.value?.focus()
  } finally {
    verifying.value = false
  }
}

async function onLogout() {
  await logout()
  await navigateTo('/login')
}
</script>

<template>
  <div class="card mx-auto max-w-md space-y-6">
    <div class="space-y-2">
      <h1 class="text-2xl font-bold text-brand-700">Verify your account</h1>
      <p v-if="hasSent" class="text-sm text-brand-900/80">
        We sent a 6-digit code to <span class="font-semibold">{{ sentTo }}</span>.
        It expires in {{ expiresText }}.
      </p>
      <p v-else class="text-sm text-brand-900/80">
        We'll send a 6-digit code to verify your email or phone number.
      </p>
    </div>

    <AuthOtpInput
      ref="otp"
      v-model="code"
      :disabled="verifying"
      :invalid="!!error"
      @complete="verify"
    />

    <p
      v-if="error"
      role="alert"
      class="rounded-xl bg-red-50 px-4 py-2.5 text-center text-sm font-medium text-red-700 ring-1 ring-red-200"
    >
      {{ error }}
    </p>

    <button
      type="button"
      class="btn-primary w-full disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="code.length !== 6 || verifying"
      @click="verify"
    >
      {{ verifying ? 'Verifying…' : 'Verify' }}
    </button>

    <!-- inactive while sending and during the resend_after countdown -->
    <button
      type="button"
      class="btn-secondary w-full disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="sending || coolingDown"
      @click="sendCode"
    >
      <template v-if="sending">Sending…</template>
      <template v-else-if="coolingDown">Resend code in {{ cooldownLabel }}</template>
      <template v-else>{{ hasSent ? 'Resend code' : 'Send code' }}</template>
    </button>

    <button type="button" class="w-full text-sm text-brand-700 hover:text-brand-500" @click="onLogout">
      Log out
    </button>
  </div>
</template>