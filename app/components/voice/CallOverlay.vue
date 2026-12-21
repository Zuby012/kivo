<script setup lang="ts">
const {
  status, incoming, remotePeerId, muted, startedAt, error,
  lastAttemptedPeerId, isVideo, cameraOn, canSwitchCamera,
  localStream, remoteStream,
  answerCall, rejectCall, hangUp, toggleMute, toggleCamera, callAgain,
  switchToVideo, switchToAudio, switchCamera,
  minimized, minimize, maximize, bindRemoteVideo,
} = useVoiceCall()

const store = useChatStore()
const ringtone = useRingtone()

const showDevices = ref(false)
const remoteVideoEl = ref<HTMLVideoElement | null>(null)
const localVideoEl = ref<HTMLVideoElement | null>(null)
const pillVideoEl = ref<HTMLVideoElement | null>(null)

const peerName = computed(() => {
  const id = remotePeerId.value ?? incoming.value?.peerId ?? lastAttemptedPeerId.value
  if (!id) return 'Unknown'
  const chat = store.chats.value.find((c) => c.kind === 'direct' && c.remote_id === id)
  return chat?.name ?? id.slice(0, 8)
})

const canMinimize = computed(
  () => status.value === 'calling' || status.value === 'active' || status.value === 'reconnecting',
)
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
  if (status.value === 'ringing') return incoming.value?.video ? 'Incoming video call' : 'Incoming voice call'
  if (status.value === 'active') return duration.value || 'Connected'
  if (status.value === 'reconnecting') return 'Reconnecting…'
  return ''
})

watch(status, (s) => {
  if (s === 'calling') ringtone.startRingback()
  else if (s === 'ringing') ringtone.startRinging()
  else ringtone.stop()
}, { immediate: true })

watch(status, (s) => {
  if (s === 'idle' || s === 'error') showDevices.value = false
})
watch(minimized, (m) => { if (m) showDevices.value = false })

function attachVideoTo(el: HTMLVideoElement | null, stream: MediaStream | null) {
  if (!el) return
  if (el.srcObject !== stream) {
    el.srcObject = stream
    if (stream) el.play().catch(() => {})
  }
}

// Remote video (full overlay)
watch([remoteVideoEl, () => remoteStream.value], ([el, stream]) => {
  attachVideoTo(el, stream)
  if (el) bindRemoteVideo(el)
  else bindRemoteVideo(null)
})

// Remote video (pill thumbnail, muted)
watch([pillVideoEl, () => remoteStream.value], ([el, stream]) => {
  attachVideoTo(el, stream)
})

// Local preview
watch([localVideoEl, () => localStream.value], ([el, stream]) => {
  attachVideoTo(el, stream)
})

const fullOverlayClass = computed(() => {
  if (status.value === 'error') return 'fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-brand-900/95 p-6 text-center text-brand-50'
  if (isVideo.value) return 'fixed inset-0 z-[100] bg-black text-white'
  return 'fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-brand-900/95 p-6 text-center text-brand-50'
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
    <video
      v-if="isVideo"
      ref="pillVideoEl"
      autoplay
      playsinline
      muted
      class="h-9 w-9 rounded-full bg-black object-cover"
    />
    <UiAvatar v-else :name="peerName" class="h-9 w-9 text-xs" />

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
      v-if="isVideo && status === 'active'"
      type="button"
      :aria-label="cameraOn ? 'Turn camera off' : 'Turn camera on'"
      class="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-700/40
             text-brand-50 transition hover:bg-brand-700/60"
      @click.stop="toggleCamera"
    >
      <Icon :name="cameraOn ? 'lucide:video' : 'lucide:video-off'" class="h-4 w-4" />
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

  <!-- Full overlay: v-if only mounts when not idle; v-show hides it during minimize,
       keeping the <video> element in the DOM so audio keeps playing. -->
  <div
    v-if="status !== 'idle'"
    v-show="!showPill"
    :class="fullOverlayClass"
  >
    <!-- Minimize button (shared across modes) -->
    <button
      v-if="canMinimize"
      type="button"
      aria-label="Minimize call"
      class="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] z-20 grid h-11 w-11
             place-items-center rounded-full bg-brand-700/40 text-brand-50
             transition hover:bg-brand-700/60"
      @click="minimize"
    >
      <Icon name="lucide:chevron-down" class="h-5 w-5" />
    </button>

    <!-- ERROR SCREEN -->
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

    <!-- VIDEO LAYOUT -->
    <template v-else-if="isVideo">
      <video
        ref="remoteVideoEl"
        autoplay
        playsinline
        muted
        class="absolute inset-0 h-full w-full bg-black object-cover"
      />
      <div class="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/40" />

      <div class="relative z-10 flex items-start p-4 pt-[max(1rem,env(safe-area-inset-top))] pr-16">
        <div>
          <p class="text-lg font-semibold">{{ peerName }}</p>
          <p class="text-sm text-white/70">{{ statusText }}</p>
        </div>
      </div>

      <div class="absolute bottom-32 right-4 z-10 lg:bottom-36 lg:right-6">
        <video
          ref="localVideoEl"
          autoplay
          playsinline
          muted
          class="h-40 w-32 rounded-xl bg-black object-cover shadow-raised ring-2 ring-white/20
                transition-opacity lg:h-56 lg:w-44"
          :class="!cameraOn && 'opacity-0'"
        />
        <button
          v-if="canSwitchCamera && status === 'active' && cameraOn"
          type="button"
          aria-label="Switch camera"
          class="absolute left-2 top-2 grid h-8 w-8 place-items-center rounded-full
                bg-black/60 text-white backdrop-blur transition hover:bg-black/80"
          @click="switchCamera"
        >
          <Icon name="lucide:switch-camera" class="h-4 w-4" />
        </button>
      </div>

      <div class="absolute inset-x-0 bottom-0 z-10 flex justify-center gap-4 pb-[max(2rem,env(safe-area-inset-bottom))]">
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
            :aria-label="cameraOn ? 'Turn camera off' : 'Turn camera on'"
            @click="toggleCamera"
          >
            <Icon :name="cameraOn ? 'lucide:video' : 'lucide:video-off'" class="h-6 w-6" />
          </button>
          <button
            v-if="status === 'active'"
            class="btn-secondary h-16 w-16 rounded-full"
            aria-label="Switch to audio call"
            @click="switchToAudio"
          >
            <Icon name="lucide:phone" class="h-6 w-6" />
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

    <!-- AUDIO LAYOUT -->
    <template v-else>
      <UiAvatar :name="peerName" class="h-24 w-24 text-4xl" />
      <div>
        <p class="text-2xl font-bold">{{ peerName }}</p>
        <p class="mt-1 text-brand-200/70">{{ statusText }}</p>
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
            aria-label="Switch to video call"
            @click="switchToVideo"
          >
            <Icon name="lucide:video" class="h-6 w-6" />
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