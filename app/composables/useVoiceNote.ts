const MAX_DURATION_MS = 60_000

export const useVoiceNote = () => {
  const recording = useState<boolean>('voice-note-recording', () => false)
  const elapsedMs = useState<number>('voice-note-elapsed', () => 0)
  const error = useState<string>('voice-note-error', () => '')

  let recorder: MediaRecorder | null = null
  let stream: MediaStream | null = null
  let chunks: Blob[] = []
  let startAt = 0
  let timer: ReturnType<typeof setInterval> | undefined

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
  }

  async function start(): Promise<void> {
    error.value = ''
    if (recording.value) return
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Recording is not supported in this browser')
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      chunks = []

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : undefined
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }

      recorder.start()
      recording.value = true
      startAt = Date.now()
      timer = setInterval(() => {
        elapsedMs.value = Date.now() - startAt
        if (elapsedMs.value >= MAX_DURATION_MS) {
          // Auto-stop at max — emits a stop via the caller's listener; the UI
          // should treat this the same as tapping "send".
          void stopInternal()
        }
      }, 100)
    } catch (e: any) {
      if (e?.name === 'NotAllowedError') error.value = 'Microphone permission denied'
      else if (e?.name === 'NotFoundError') error.value = 'No microphone found'
      else error.value = e?.message ?? 'Could not start recording'
      cleanup()
      throw e
    }
  }

  // Called by the auto-stop timer — produces a blob but does NOT resolve to the
  // caller (the caller is waiting on stop()). We fire a custom hook that
  // Composer watches instead.
  async function stopInternal() {
    if (!recorder) { cleanup(); return }
    const rec = recorder
    rec.onstop = () => {
      const blob = chunks.length ? new Blob(chunks, { type: rec.mimeType || 'audio/webm' }) : null
      cleanup()
      if (blob) autoStoppedBlob.value = blob
    }
    try { rec.stop() } catch { cleanup() }
  }

  const autoStoppedBlob = useState<Blob | null>('voice-note-auto-stopped-blob', () => null)

  async function stop(): Promise<Blob | null> {
    if (!recorder) { cleanup(); return null }
    return new Promise<Blob | null>((resolve) => {
      const rec = recorder!
      rec.onstop = () => {
        const blob = chunks.length ? new Blob(chunks, { type: rec.mimeType || 'audio/webm' }) : null
        cleanup()
        resolve(blob)
      }
      try { rec.stop() } catch { cleanup(); resolve(null) }
    })
  }

  function cancel() { cleanup() }

  function consumeAutoStopped(): Blob | null {
    const b = autoStoppedBlob.value
    autoStoppedBlob.value = null
    return b
  }

  return { recording, elapsedMs, error, start, stop, cancel, consumeAutoStopped }
}