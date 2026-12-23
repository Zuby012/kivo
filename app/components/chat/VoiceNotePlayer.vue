<script setup lang="ts">
import { getVoiceBlob } from '~/utils/voiceNoteDb'

const props = defineProps<{
  messageId: string
  durationMs: number
  mine?: boolean
}>()

const audioEl = ref<HTMLAudioElement | null>(null)
const playing = ref(false)
const currentTime = ref(0)
const ready = ref(false)
const loading = ref(false)
const error = ref('')
const usingFallback = ref(false)
const progressBarEl = ref<HTMLElement | null>(null)
const dragging = ref(false)
let dragPointerId: number | null = null
let dragRect: DOMRect | null = null
let pendingSeekSeconds = 0
let positionBeforeDrag = 0

let blobUrl: string | null = null

// Fallback audio state (module-scoped to the component instance)
let fallbackCtx: AudioContext | null = null
let fallbackBuffer: AudioBuffer | null = null
let sourceNode: AudioBufferSourceNode | null = null
let fallbackStartAt = 0
let fallbackStartOffset = 0
let fallbackTimer: ReturnType<typeof setInterval> | undefined

const totalDuration = computed(() => Math.max(0, props.durationMs / 1000))

const showPosition = computed(() => playing.value || dragging.value || currentTime.value > 0)

const displayDuration = computed(() => {
  const t = showPosition.value ? currentTime.value : totalDuration.value
  const s = Math.floor(t)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
})

const progress = computed(() => {
  if (totalDuration.value === 0) return 0
  return Math.min(100, (currentTime.value / totalDuration.value) * 100)
})

// -------- Native <audio> path --------

async function tryNativeLoad(url: string): Promise<boolean> {
  if (!audioEl.value) return false
  return new Promise((resolve) => {
    const el = audioEl.value!
    const cleanup = () => {
      el.removeEventListener('canplay', onOk)
      el.removeEventListener('error', onErr)
    }
    const onOk = () => { cleanup(); resolve(true) }
    const onErr = () => { cleanup(); resolve(false) }
    el.addEventListener('canplay', onOk, { once: true })
    el.addEventListener('error', onErr, { once: true })
    el.src = url
    el.load()
  })
}

async function nativePlay() {
  if (!audioEl.value) return
  try {
    await audioEl.value.play()
  } catch (e) {
    console.warn('[voice-player] native play failed', e)
  }
}

function nativePause() {
  audioEl.value?.pause()
}

function nativeSeek(ratio: number) {
  if (!audioEl.value || !ready.value) return
  const target = ratio * totalDuration.value
  audioEl.value.currentTime = Math.max(0, Math.min(totalDuration.value, target))
  currentTime.value = target
}

function onNativeTimeUpdate() {
  if (!audioEl.value || dragging.value) return
  currentTime.value = audioEl.value.currentTime
}

function onNativeEnded() {
  playing.value = false
  currentTime.value = 0
  if (audioEl.value) audioEl.value.currentTime = 0
}

// -------- WebCodecs fallback path --------

async function loadFallback(blob: Blob): Promise<boolean> {
  try {
    if (typeof AudioDecoder === 'undefined') {
      console.warn('[voice-player] AudioDecoder not available')
      return false
    }

    // Lazy import — only loads when a voice note actually needs the fallback.
    const { Input, ALL_FORMATS, BlobSource } = await import('mediabunny')

    const input = new Input({
      source: new BlobSource(blob),
      formats: ALL_FORMATS,
    })

    const audioTrack = await input.getPrimaryAudioTrack()
    if (!audioTrack) {
      console.warn('[voice-player] no audio track in blob')
      return false
    }

    const decoderConfig = await audioTrack.getDecoderConfig()
    if (!decoderConfig) {
      console.warn('[voice-player] no decoder config')
      return false
    }

    // Collect all encoded packets first
    const packets: { data: Uint8Array; timestamp: number; duration: number }[] = []
    for await (const packet of audioTrack.packets()) {
      packets.push({
        data: packet.data,
        timestamp: packet.timestamp,
        duration: packet.duration,
      })
    }

    if (!packets.length) {
      console.warn('[voice-player] no audio packets')
      return false
    }

    // Decode via AudioDecoder
    const decoded: AudioData[] = []
    let decodeError: Error | null = null

    const decoder = new AudioDecoder({
      output: (audioData) => { decoded.push(audioData) },
      error: (e) => { decodeError = e },
    })

    decoder.configure(decoderConfig)

    for (const p of packets) {
      if (decodeError) break
      try {
        decoder.decode(new EncodedAudioChunk({
          type: 'key',
          timestamp: p.timestamp,
          duration: p.duration,
          data: p.data,
        }))
      } catch (e) {
        console.warn('[voice-player] decode error', e)
        decodeError = e as Error
        break
      }
    }

    try { await decoder.flush() } catch {}
    decoder.close()

    if (decodeError || !decoded.length) {
      console.warn('[voice-player] decode failed', decodeError)
      decoded.forEach((d) => d.close())
      return false
    }

    // Combine AudioData chunks into a single AudioBuffer
    const first = decoded[0]!
    const sampleRate = first.sampleRate
    const channels = first.numberOfChannels
    const totalFrames = decoded.reduce((sum, d) => sum + d.numberOfFrames, 0)

    const ctx = new AudioContext({ sampleRate })
    const buffer = ctx.createBuffer(channels, totalFrames, sampleRate)

    let frameOffset = 0
    for (const d of decoded) {
      const chArrays: Float32Array[] = []
      for (let c = 0; c < channels; c++) {
        const arr = new Float32Array(d.numberOfFrames)
        try {
          d.copyTo(arr, { planeIndex: c, format: 'f32-planar' })
        } catch {
          // Fallback to interleaved if planar isn't supported
          const interleaved = new Float32Array(d.numberOfFrames * channels)
          d.copyTo(interleaved, { planeIndex: 0, format: 'f32' })
          for (let i = 0; i < d.numberOfFrames; i++) arr[i] = interleaved[i * channels + c]!
        }
        chArrays.push(arr)
      }
      for (let c = 0; c < channels; c++) {
        buffer.copyToChannel(chArrays[c]!, c, frameOffset)
      }
      frameOffset += d.numberOfFrames
      d.close()
    }

    fallbackCtx = ctx
    fallbackBuffer = buffer
    usingFallback.value = true
    return true
  } catch (e) {
    console.error('[voice-player] fallback load failed', e)
    return false
  }
}

function startFallbackPlayback(fromSeconds: number) {
  if (!fallbackCtx || !fallbackBuffer) return

  // Resume the AudioContext (user gesture already happened — the play click)
  fallbackCtx.resume().catch(() => {})

  const source = fallbackCtx.createBufferSource()
  source.buffer = fallbackBuffer
  source.connect(fallbackCtx.destination)

  fallbackStartAt = fallbackCtx.currentTime
  fallbackStartOffset = fromSeconds

  source.onended = () => {
    if (sourceNode !== source) return
    sourceNode = null
    playing.value = false
    if (dragging.value) return
    currentTime.value = totalDuration.value
  }

    source.start(0, fromSeconds)
    sourceNode = source
    playing.value = true

    if (fallbackTimer) clearInterval(fallbackTimer)
    fallbackTimer = setInterval(() => {
      if (!fallbackCtx || !playing.value || dragging.value) return
      const elapsed = fallbackCtx.currentTime - fallbackStartAt
      currentTime.value = Math.min(totalDuration.value, fallbackStartOffset + elapsed)
    }, 100)
}

function pauseFallback() {
  if (sourceNode) {
    try { sourceNode.stop() } catch {}
    sourceNode = null
  }
  if (fallbackTimer) { clearInterval(fallbackTimer); fallbackTimer = undefined }
  playing.value = false
}

function stopFallback() {
  pauseFallback()
  currentTime.value = 0
}

function seekFallback(seconds: number) {
  const wasPlaying = playing.value
  pauseFallback()
  currentTime.value = Math.max(0, Math.min(totalDuration.value, seconds))
  if (wasPlaying) startFallbackPlayback(currentTime.value)
}

// -------- Unified control --------

async function toggle() {
  if (playing.value) {
    if (usingFallback.value) pauseFallback()
    else nativePause()
    return
  }

  if (!ready.value) {
    loading.value = true
    error.value = ''
    try {
      const blob = await getVoiceBlob(props.messageId)
      if (!blob) {
        error.value = 'Voice note unavailable'
        return
      }
      blobUrl = URL.createObjectURL(blob)

      // Try native decoding first. If it works, we're done — no need for fallback.
      const nativeOk = await tryNativeLoad(blobUrl)
      if (nativeOk) {
        ready.value = true
        if (pendingSeekSeconds > 0 && audioEl.value) {
          audioEl.value.currentTime = pendingSeekSeconds
          currentTime.value = pendingSeekSeconds
        }
        pendingSeekSeconds = 0
        await nativePlay()
        return
      }

      // Native failed — try WebCodecs fallback
      const fallbackOk = await loadFallback(blob)
      if (!fallbackOk) {
        error.value = 'Cannot play this voice note in this browser'
        return
      }
      ready.value = true
      const startFrom = pendingSeekSeconds
      pendingSeekSeconds = 0
      if (startFrom > 0) currentTime.value = startFrom
      startFallbackPlayback(startFrom)
    } catch (e) {
      console.error('[voice-player] load failed', e)
      error.value = 'Could not load voice note'
    } finally {
      loading.value = false
    }
    return
  }

  // Already loaded — resume
  if (usingFallback.value) {
    startFallbackPlayback(currentTime.value)
  } else {
    await nativePlay()
  }
}

function ratioFromEvent(e: PointerEvent | MouseEvent): number {
  const bar = progressBarEl.value
  if (!bar) return 0
  const rect = dragRect ?? bar.getBoundingClientRect()
  const x = e.clientX - rect.left
  return Math.max(0, Math.min(1, x / rect.width))
}

function previewSeek(ratio: number) {
  currentTime.value = ratio * totalDuration.value
}

function commitSeek(ratio: number) {
  if (totalDuration.value === 0) return
  const target = ratio * totalDuration.value
  currentTime.value = target
  if (!ready.value) {
    // Blob not loaded yet — the position so play() can start from here.
    pendingSeekSeconds = target
    return
  }
  if (usingFallback.value) {
    seekFallback(target)
  } else if (audioEl.value) {
    nativeSeek(ratio)
  }
}

function onPointerDown(e: PointerEvent) {
  if (totalDuration.value === 0) return
  const bar = progressBarEl.value
  if (!bar) return

  e.preventDefault()
  bar.focus({ preventScroll: true })

  dragging.value = true
  positionBeforeDrag = currentTime.value
  dragPointerId = e.pointerId
  dragRect = bar.getBoundingClientRect()
  try { bar.setPointerCapture(e.pointerId) } catch {}

  previewSeek(ratioFromEvent(e))
}

function onPointerMove(e: PointerEvent) {
  if (!dragging.value || e.pointerId !== dragPointerId) return
  e.preventDefault()
  previewSeek(ratioFromEvent(e))
}

function onPointerUp(e: PointerEvent) {
  if (!dragging.value || e.pointerId !== dragPointerId) return
  e.preventDefault()

  const ratio = ratioFromEvent(e)
  commitSeek(ratio)

  if (dragPointerId !== null && progressBarEl.value) {
    try { progressBarEl.value.releasePointerCapture(dragPointerId) } catch {}
  }
  dragging.value = false
  dragPointerId = null
  dragRect = null
}

function onPointerCancel(e: PointerEvent) {
  if (!dragging.value) return
  if (dragPointerId !== null && progressBarEl.value) {
    try { progressBarEl.value.releasePointerCapture(dragPointerId) } catch {}
  }
  dragging.value = false
  dragPointerId = null
  dragRect = null
  currentTime.value = positionBeforeDrag
}

function onKeydown(e: KeyboardEvent) {
  if (totalDuration.value === 0) return
  const step = totalDuration.value / 20
  let target = currentTime.value
  if (e.key === 'ArrowLeft') target = Math.max(0, target - step)
  else if (e.key === 'ArrowRight') target = Math.min(totalDuration.value, target + step)
  else if (e.key === 'Home') target = 0
  else if (e.key === 'End') target = totalDuration.value
  else return
  e.preventDefault()
  currentTime.value = target
  commitSeek(target / totalDuration.value)
}

onBeforeUnmount(() => {
  if (dragPointerId !== null && progressBarEl.value) {
    try { progressBarEl.value.releasePointerCapture(dragPointerId) } catch {}
  }
  dragging.value = false
  dragPointerId = null
  dragRect = null
  pendingSeekSeconds = 0

  pauseFallback()
  if (fallbackCtx) { fallbackCtx.close().catch(() => {}); fallbackCtx = null }
  fallbackBuffer = null
  if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null }
  if (audioEl.value) { audioEl.value.src = ''; audioEl.value.load() }
})
</script>

<template>
  <div class="flex items-center gap-3">
    <audio
      ref="audioEl"
      preload="none"
      @play="playing = true"
      @pause="playing = false"
      @timeupdate="onNativeTimeUpdate"
      @ended="onNativeEnded"
    />

    <button
      type="button"
      :aria-label="playing ? 'Pause' : 'Play'"
      :disabled="loading"
      class="grid h-10 w-10 shrink-0 place-items-center rounded-full transition active:scale-95 disabled:opacity-60"
      :class="mine ? 'bg-white/20 text-white hover:bg-white/30' : 'bg-brand-500 text-white hover:bg-brand-400'"
      @click="toggle"
    >
      <Icon :name="loading ? 'lucide:loader-circle' : playing ? 'lucide:pause' : 'lucide:play'" class="h-5 w-5" :class="loading && 'animate-spin'" />
    </button>

    <div class="min-w-0 flex-1">
      <div
        ref="progressBarEl"
        class="flex h-6 cursor-pointer touch-none items-center"
        role="slider"
        tabindex="0"
        :aria-valuenow="Math.round(progress)"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-label="`Seek voice note (${displayDuration})`"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerCancel"
        @lostpointercapture="onPointerCancel"
        @keydown="onKeydown"
      >
        <div
          class="flex h-2 w-full items-center rounded-full"
          :class="mine ? 'bg-white/20' : 'bg-brand-200/20'"
        >
          <div
            class="h-2 rounded-full"
            :class="[mine ? 'bg-white' : 'bg-brand-400', !dragging && 'transition-[width] duration-150']"
            :style="{ width: progress + '%' }"
          />
        </div>
      </div>
      <p
        v-if="error"
        class="mt-1 text-xs"
        :class="mine ? 'text-red-200' : 'text-red-300'"
      >
        {{ error }}
      </p>
    </div>

    <span
      class="shrink-0 tabular-nums text-xs"
      :class="mine ? 'text-white/75' : 'text-brand-200/70'"
    >
      {{ displayDuration }}
    </span>
  </div>
</template>