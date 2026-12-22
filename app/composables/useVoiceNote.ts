const MAX_DURATION_MS = 360_000       // 6 minutes
const MAX_SIZE_BYTES = 2 * 1024 * 1024 // 2 MB
const TARGET_BITRATE_BPS = 24_000

export interface VoicePayload {
  blob: Blob
  durationMs: number
}

export const useVoiceNote = () => {
  const recording = useState<boolean>('voice-note-recording', () => false)
  const elapsedMs = useState<number>('voice-note-elapsed', () => 0)
  const error = useState<string>('voice-note-error', () => '')
  const autoStopped = useState<VoicePayload | null>('voice-note-auto-stopped', () => null)

  let recorder: MediaRecorder | null = null
  let stream: MediaStream | null = null
  let chunks: Blob[] = []
  let startAt = 0
  let timer: ReturnType<typeof setInterval> | undefined
  let finishingPromise: Promise<VoicePayload | null> | null = null
  let manualStopCalled = false

  function cleanup() {
    if (timer) { clearInterval(timer); timer = undefined }
    if (recorder && recorder.state !== 'inactive') {
      try { recorder.onstop = null; recorder.stop() } catch {}
    }
    recorder = null
    if (stream) {
      stream.getTracks().forEach((t) => t.stop())
      stream = null
    }
    recording.value = false
    elapsedMs.value = 0
    chunks = []
  }

  async function start(): Promise<void> {
    error.value = ''
    manualStopCalled = false
    if (recording.value || finishingPromise) return

    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Recording is not supported in this browser')
      if (typeof MediaRecorder === 'undefined') throw new Error('MediaRecorder is not supported in this browser')

      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: { ideal: true },
          noiseSuppression: { ideal: true },
          autoGainControl: { ideal: true },
        },
      })
      chunks = []

      // Preference order: Opus in WebM (Chrome/Firefox/Edge), then AAC in MP4 (Safari).
      const candidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4;codecs=mp4a.40.2',
        'audio/mp4',
      ]
      const mimeType = candidates.find((c) => MediaRecorder.isTypeSupported(c))

      const options: MediaRecorderOptions = { audioBitsPerSecond: TARGET_BITRATE_BPS }
      if (mimeType) options.mimeType = mimeType
      recorder = new MediaRecorder(stream, options)

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data)
      }

      recorder.start()
      recording.value = true
      startAt = Date.now()
      timer = setInterval(() => {
        elapsedMs.value = Date.now() - startAt
        if (elapsedMs.value >= MAX_DURATION_MS) void finishInternal()
      }, 100)
    } catch (e: any) {
      if (e?.name === 'NotAllowedError') error.value = 'Microphone permission denied'
      else if (e?.name === 'NotFoundError') error.value = 'No microphone found'
      else error.value = e?.message ?? 'Could not start recording'
      cleanup()
      throw e
    }
  }

  function finish(): Promise<VoicePayload | null> {
    if (finishingPromise) return finishingPromise
    if (!recorder) { cleanup(); return Promise.resolve(null) }

    const rec = recorder
    const durationMs = Date.now() - startAt

    finishingPromise = new Promise<VoicePayload | null>((resolve) => {
      rec.onstop = async () => {
        const rawMime = rec.mimeType || 'audio/webm'
        const blob = chunks.length ? new Blob(chunks, { type: rawMime }) : null
        cleanup()
        finishingPromise = null

        if (!blob) { resolve(null); return }
        const result = await finalizeBlob(blob)
        resolve(result ? { blob: result, durationMs } : null)
      }
      try { rec.stop() } catch { cleanup(); finishingPromise = null; resolve(null) }
    })
    return finishingPromise
  }

  async function finishInternal(): Promise<void> {
    if (manualStopCalled) return
    const result = await finish()
    if (result && !manualStopCalled) autoStopped.value = result
  }

  async function stop(): Promise<VoicePayload | null> {
    manualStopCalled = true
    return finish()
  }

  async function finalizeBlob(blob: Blob): Promise<Blob | null> {
    if (blob.size <= MAX_SIZE_BYTES) return blob

    const reencoded = await tryReencode(blob)
    if (reencoded && reencoded.size <= MAX_SIZE_BYTES) return reencoded

    error.value = 'Recording too large (max 2 MB)'
    return null
  }

  async function tryReencode(blob: Blob): Promise<Blob | null> {
    if (typeof AudioEncoder === 'undefined') {
      console.warn('[voice-note] AudioEncoder not available — cannot re-encode')
      return null
    }
    try {
      const audioBuffer = await decodeAndResample(blob)

      const { Muxer, ArrayBufferTarget } = await import('webm-muxer')
      const muxer = new Muxer({
        target: new ArrayBufferTarget(),
        audio: {
          codec: 'A_OPUS',
          sampleRate: audioBuffer.sampleRate,
          numberOfChannels: audioBuffer.numberOfChannels,
        },
      })

      let encoderError: Error | null = null
      const encoder = new AudioEncoder({
        output: (chunk, meta) => { muxer.addAudioChunk(chunk, meta) },
        error: (e) => { encoderError = e },
      })
      encoder.configure({
        codec: 'opus',
        sampleRate: audioBuffer.sampleRate,
        numberOfChannels: audioBuffer.numberOfChannels,
        bitrate: TARGET_BITRATE_BPS,
      })

      const chCount = audioBuffer.numberOfChannels
      const chData: Float32Array[] = []
      for (let c = 0; c < chCount; c++) chData.push(audioBuffer.getChannelData(c))

      const framesPerChunk = Math.floor(audioBuffer.sampleRate / 10) // 100 ms
      const totalFrames = audioBuffer.length

      for (let offset = 0; offset < totalFrames; offset += framesPerChunk) {
        const numFrames = Math.min(framesPerChunk, totalFrames - offset)
        if (numFrames <= 0) continue

        const interleaved = new Float32Array(numFrames * chCount)
        for (let i = 0; i < numFrames; i++) {
          for (let c = 0; c < chCount; c++) {
            interleaved[i * chCount + c] = chData[c]![offset + i]!
          }
        }

        const audioData = new AudioData({
          format: 'f32',
          sampleRate: audioBuffer.sampleRate,
          numberOfFrames: numFrames,
          numberOfChannels: chCount,
          timestamp: Math.round((offset / audioBuffer.sampleRate) * 1_000_000),
          data: interleaved,
        })
        encoder.encode(audioData)
        audioData.close()
      }

      await encoder.flush()
      encoder.close()
      muxer.finalize()

      if (encoderError) throw encoderError

      const { buffer } = muxer.target
      return new Blob([buffer], { type: 'audio/webm' })
    } catch (e) {
      console.error('[voice-note] re-encode failed', e)
      return null
    }
  }

  async function decodeAndResample(blob: Blob): Promise<AudioBuffer> {
    const arrayBuffer = await blob.arrayBuffer()
    const decodeCtx = new OfflineAudioContext(1, 1, 48000)
    const decoded = await decodeCtx.decodeAudioData(arrayBuffer)

    if (decoded.sampleRate === 48000) return decoded

    const targetLength = Math.ceil(decoded.duration * 48000)
    const resampleCtx = new OfflineAudioContext(decoded.numberOfChannels, targetLength, 48000)
    const source = resampleCtx.createBufferSource()
    source.buffer = decoded
    source.connect(resampleCtx.destination)
    source.start()
    return resampleCtx.startRendering()
  }

  function cancel() { cleanup() }

  function consumeAutoStopped(): VoicePayload | null {
    const v = autoStopped.value
    autoStopped.value = null
    return v
  }

  return { recording, elapsedMs, error, autoStopped, start, stop, cancel, consumeAutoStopped }
}