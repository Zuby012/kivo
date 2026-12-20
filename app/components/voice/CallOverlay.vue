<script setup lang="ts">
const {
  status, incoming, remotePeerId, muted, startedAt, error,
  lastAttemptedPeerId, answerCall, rejectCall, hangUp, toggleMute, callAgain,
  minimized, minimize, maximize,
} = useVoiceCall()

const store = useChatStore()
const ringtone = useRingtone()

watch(
  status,
  (s) => {
    if (s === 'calling') ringtone.startRingback()
    else if (s === 'ringing') ringtone.startRinging()
    else ringtone.stop()
  },
  { immediate: true },
)

const showDevices = ref(false)

const peerName = computed(() => {
  const id = remotePeerId.value ?? incoming.value?.peerId ?? lastAttemptedPeerId.value
  if (!id) return 'Unknown'
  const chat = store.chats.value.find((c) => c.kind === 'direct' && c.remote_id === id)
  return chat?.name ?? id.slice(0, 8)
})

const canMinimize = computed(
  () => status.value === 'calling' || status.value === 'active' || status.value === 'reconnecting',
)

// "Show the pill" condition — minimized AND the current state allows minimizing.
const showPill = computed(() => minimized.value && canMinimize.value)

const duration = ref('')
let durationTimer: ReturnType<typeof setInterval> | undefined

watch(startedAt, (t) => {
  if (durationTimer) { clearInterval(durationTimer); durationTimer = undefined }
  if (!t) { duration.value = ''; return }
  const tick = () => {
    const s = Math.floor((Date.now() - t) / 1000)
    duration.value = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  }
  tick()
  durationTimer = setInterval(tick, 1000)
})

onBeforeUnmount(() => { if (durationTimer) clearInterval(durationTimer) })

const statusText = computed(() => {
  if (status.value === 'calling') return 'Calling…'
  if (status.value === 'active') return duration.value || 'In call'
  if (status.value === 'reconnecting') return 'Reconnecting…'
  return ''
})

watch(status, (s) => {
  if (s === 'idle' || s === 'error') showDevices.value = false
})

watch(minimized, (m) => {
  if (m) showDevices.value = false
})
</script>

<template>
  <!-- Minimized pill -->
  <div
    v-if="showPill"
    class="fixed left-1/2 top-[max(0.5rem,env(safe-area-inset-top))] z-[90] flex
           -translate-x-1/2 cursor-pointer items-center gap-2 rounded-full bg-brand-900/95
           py-1.5 pl-2 pr-2 shadow-raised backdrop-blur ring-1 ring-brand-200/15
           transition hover:bg-brand-900"
    role="button"
    tabindex="0"
    :aria-label="`Expand call with ${peerName}`"
    @click="maximize"
    @keydown.enter="maximize"
    @keydown.space.prevent="maximize"
  >
    <UiAvatar :name="peerName" class="h-9 w-9 text-xs" />
    <div class="min-w-0 max-w-[120px] pr-1">
      <p class="truncate text-xs font-semibold">{{ peerName }}</p>
      <p class="text-[10px] text-brand-200/70">{{ statusText }}</p>
    </div>
    <button
      v-if="status === 'active'"
      type="button"
      :aria-label="muted ? 'Unmute' : 'Mute'"
      class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-700/40
             text-brand-50 transition hover:bg-brand-700/60"
      @click.stop="toggleMute"
    >
      <Icon :name="muted ? 'lucide:mic-off' : 'lucide:mic'" class="h-4 w-4" />
    </button>
    <button
      type="button"
      aria-label="Hang up"
      class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-red-600
             text-white transition hover:bg-red-700"
      @click.stop="hangUp"
    >
      <Icon name="lucide:phone-off" class="h-4 w-4" />
    </button>
  </div>

  <!-- Full overlay -->
  <div
    v-if="status !== 'idle' && !showPill"
    class="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6
           bg-brand-900/95 p-6 text-center text-brand-50"
  >
    <button
      v-if="canMinimize"
      type="button"
      aria-label="Minimize call"
      class="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] grid h-11 w-11
             place-items-center rounded-full bg-brand-700/40 text-brand-50
             transition hover:bg-brand-700/60"
      @click="minimize"
    >
      <Icon name="lucide:chevron-down" class="h-5 w-5" />
    </button>

    <template v-if="status === 'error'">
      <Icon name="lucide:phone-off" class="h-16 w-16 text-red-400" />
      <div>
        <p class="text-xl font-bold">{{ error }}</p>
        <p v-if="peerName !== 'Unknown'" class="mt-1 text-brand-200/70">{{ peerName }}</p>
      </div>
      <div class="flex gap-3">
        <button class="btn-secondary" @click="hangUp">Close</button>
        <button v-if="lastAttemptedPeerId" class="btn-primary gap-2" @click="callAgain">
          <Icon name="lucide:phone" class="h-5 w-5" />
          {{ error === 'Missed call' ? 'Call back' : 'Call again' }}
        </button>
      </div>
    </template>

    <template v-else>
      <UiAvatar :name="peerName" class="h-24 w-24 text-4xl" />
      <div>
        <p class="text-2xl font-bold">{{ peerName }}</p>
        <p class="mt-1 text-brand-200/70">
          <template v-if="status === 'calling'">Calling…</template>
          <template v-else-if="status === 'ringing'">Incoming voice call</template>
          <template v-else-if="status === 'active'">{{ duration || 'Connected' }}</template>
          <template v-else-if="status === 'reconnecting'">Reconnecting…</template>
        </p>
      </div>

      <div class="flex gap-4">
        <template v-if="status === 'ringing'">
          <button class="btn-danger h-16 w-16 rounded-full" aria-label="Reject" @click="rejectCall">
            <Icon name="lucide:phone-off" class="h-6 w-6" />
          </button>
          <button class="btn-primary h-16 w-16 rounded-full" aria-label="Answer" @click="answerCall">
            <Icon name="lucide:phone" class="h-6 w-6" />
          </button>
        </template>
        <template v-else-if="status === 'calling' || status === 'active' || status === 'reconnecting'">
          <button
            v-if="status === 'active'"
            class="btn-secondary h-16 w-16 rounded-full"
            :aria-label="muted ? 'Unmute' : 'Mute'"
            @click="toggleMute"
          >
            <Icon :name="muted ? 'lucide:mic-off' : 'lucide:mic'" class="h-6 w-6" />
          </button>
          <button
            v-if="status === 'active'"
            class="btn-secondary h-16 w-16 rounded-full"
            aria-label="Audio devices"
            @click="showDevices = true"
          >
            <Icon name="lucide:settings-2" class="h-6 w-6" />
          </button>
          <button class="btn-danger h-16 w-16 rounded-full" aria-label="Hang up" @click="hangUp">
            <Icon name="lucide:phone-off" class="h-6 w-6" />
          </button>
        </template>
      </div>
    </template>

    <VoiceDevicePicker v-if="showDevices" @close="showDevices = false" />
  </div>
</template>