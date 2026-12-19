import Peer, { type MediaConnection } from 'peerjs'

type CallStatus = 'idle' | 'calling' | 'ringing' | 'active' | 'reconnecting' | 'error'

const CALL_TIMEOUT_MS = 120_000
const RING_TIMEOUT_MS = 120_000
const RECONNECT_TIMEOUT_MS = 60_000
const PEER_OPEN_TIMEOUT_MS = 60_000

interface IncomingCall {
  peerId: string
  connection: MediaConnection
}

// Module-level, client-only. Never serialized — Peer / MediaStream / MediaConnection
// cannot survive SSR state snapshots, so they must not live in useState.
let peerInstance: Peer | null = null
let localStream: MediaStream | null = null
let currentCall: MediaConnection | null = null
let remoteAudio: HTMLAudioElement | null = null
let ringTimer: ReturnType<typeof setTimeout> | undefined
let reconnectTimer: ReturnType<typeof setTimeout> | undefined
let pendingCallId = 0
let pendingSpeakerId: string | null = null

const MIC_PREF_KEY = 'voice-mic-id'
const SPEAKER_PREF_KEY = 'voice-speaker-id'

function loadPref(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}
function savePref(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch {}
}

export const useVoiceCall = () => {
  const status = useState<CallStatus>('voice-status', () => 'idle')
  const remotePeerId = useState<string | null>('voice-remote-id', () => null)
  const incoming = useState<IncomingCall | null>('voice-incoming', () => null)
  const error = useState<string>('voice-error', () => '')
  const muted = useState<boolean>('voice-muted', () => false)
  const startedAt = useState<number | null>('voice-started-at', () => null)
  const currentMicId = useState<string | null>('voice-mic-id', () => loadPref(MIC_PREF_KEY))
  const currentSpeakerId = useState<string | null>('voice-speaker-id', () => loadPref(SPEAKER_PREF_KEY))

  const { user } = useAuth()
  const api = useApi()

  function clearRingTimer() {
    if (ringTimer) { clearTimeout(ringTimer); ringTimer = undefined }
  }
  function clearReconnectTimer() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = undefined }
  }

  // Full reset. Increments pendingCallId FIRST so any in-flight callbacks from
  // the previous call see the increment and bail out before we close the call.
  function reset() {
    pendingCallId++
    try { currentCall?.close() } catch {}
    clearRingTimer()
    clearReconnectTimer()
    currentCall = null
    status.value = 'idle'
    remotePeerId.value = null
    muted.value = false
    startedAt.value = null
    error.value = ''
    if (remoteAudio) {
      remoteAudio.srcObject = null
      remoteAudio.remove()
      remoteAudio = null
    }
    if (localStream) {
      localStream.getTracks().forEach((t) => t.stop())
      localStream = null
    }
  }

  function fail(message: string) {
    reset()
    error.value = message
    status.value = 'error'
  }

  function attachPeerListeners(p: Peer) {
    p.on('call', (call) => {
      if (status.value !== 'idle') {
        // Busy: auto-reject. Close immediately so caller sees an error.
        try { call.close() } catch {}
        return
      }
      incoming.value = { peerId: call.peer, connection: call }
      status.value = 'ringing'

      ringTimer = setTimeout(() => {
        if (status.value === 'ringing') {
          try { incoming.value?.connection.close() } catch {}
          incoming.value = null
          status.value = 'idle'
        }
      }, RING_TIMEOUT_MS)

      call.on('close', () => {
        if (status.value === 'ringing') {
          clearRingTimer()
          incoming.value = null
          status.value = 'idle'
        }
      })
    })

    p.on('error', (err: any) => {
      const type = err?.type
      if (type === 'peer-unavailable' && status.value === 'calling') {
        fail('User is offline')
      }
      // 'unavailable-id' handled in waitForOpen. Network errors: PeerJS retries.
    })
  }

  function waitForOpen(p: Peer): Promise<Peer> {
    if (p.destroyed) return Promise.reject(new Error('Peer destroyed'))
    if (p.open) return Promise.resolve(p)

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanupListeners()
        p.destroy()
        peerInstance = null
        reject(new Error('Could not connect to PeerServer'))
      }, PEER_OPEN_TIMEOUT_MS)

      function cleanupListeners() {
        clearTimeout(timer)
        p.off('open', onOpen)
        p.off('error', onError)
      }
      function onOpen() {
        cleanupListeners()
        resolve(p)
      }
      function onError(err: any) {
        cleanupListeners()
        p.destroy()
        peerInstance = null
        if (err?.type === 'unavailable-id') {
          reject(new Error('This account is open in another tab. Close other tabs to receive calls here.'))
        } else {
          reject(new Error(err?.message ?? 'PeerServer error'))
        }
      }

      p.once('open', onOpen)
      p.once('error', onError)
    })
  }

  async function ensurePeer(): Promise<Peer> {
    if (peerInstance && !peerInstance.destroyed) {
      return peerInstance.open ? Promise.resolve(peerInstance) : waitForOpen(peerInstance)
    }
    if (!user.value) return Promise.reject(new Error('Not signed in'))
    const creds = await api<{ iceServers: RTCIceServer[] }>('/api/turn-credentials')

    const p = new Peer(user.value.id, {
    config: {
        iceServers: creds.iceServers,
    },
    })
    peerInstance = p
    attachPeerListeners(p)
    return waitForOpen(p)
  }

  async function ensureRegistered() {
    try {
      await ensurePeer()
    } catch (e) {
      console.warn('[voice] peer registration failed:', e)
    }
  }

  function destroy() {
    reset()
    try { peerInstance?.destroy() } catch {}
    peerInstance = null
  }

  async function getAudio(deviceId?: string | null): Promise<MediaStream> {
    if (localStream) return localStream
    if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Your browser does not support voice calls')
    }
    const prefer = deviceId ?? currentMicId.value ?? undefined
    try {
        localStream = await navigator.mediaDevices.getUserMedia({
        audio: {
            echoCancellation: { ideal: true },
            noiseSuppression: { ideal: true },
            autoGainControl: { ideal: true },
            // `ideal` falls back to the default mic if the saved device disappeared
            ...(prefer ? { deviceId: { ideal: prefer } } : {}),
        },
        video: false,
        })
        // Record which device we actually got (in case fallback happened)
        const used = localStream.getAudioTracks()[0]?.getSettings?.().deviceId
        if (used) currentMicId.value = used
        return localStream
    } catch (e: any) {
        if (e?.name === 'NotAllowedError') throw new Error('Microphone permission denied')
        if (e?.name === 'NotFoundError') throw new Error('No microphone found')
        throw new Error('Could not access microphone')
    }
    }

  function attachRemoteStream(call: MediaConnection, callId: number) {
    call.on('stream', (stream) => {
      if (callId !== pendingCallId) return
      if (!remoteAudio) {
        remoteAudio = new Audio()
        remoteAudio.autoplay = true
        document.body.appendChild(remoteAudio)
        // Apply saved speaker preference if supported
        const sinkTarget = currentSpeakerId.value ?? pendingSpeakerId
        if (sinkTarget && 'setSinkId' in remoteAudio) {
            ;(remoteAudio as any).setSinkId(sinkTarget).catch((e: any) => {
            console.warn('[voice] could not apply saved speaker', e)
            })
        }
        pendingSpeakerId = null
        }
      remoteAudio.srcObject = stream
      remoteAudio.play().catch(() => {
        // Autoplay blocked. Retry on first user gesture.
        const retry = () => {
          remoteAudio?.play().catch(() => {})
          document.removeEventListener('click', retry)
        }
        document.addEventListener('click', retry)
      })
    })

    call.on('close', () => {
      if (callId !== pendingCallId) return
      reset()
    })

    call.on('error', (e: any) => {
      if (callId !== pendingCallId) return
      fail(e?.message ?? 'Call error')
    })

    // Watch ICE state for network loss / recovery.
    const pc = call.peerConnection
    if (pc) {
      pc.oniceconnectionstatechange = () => {
        if (callId !== pendingCallId) return
        const state = pc.iceConnectionState
        if (state === 'disconnected' && status.value === 'active') {
          status.value = 'reconnecting'
          reconnectTimer = setTimeout(() => {
            if (status.value === 'reconnecting') fail('Connection lost')
          }, RECONNECT_TIMEOUT_MS)
        } else if (state === 'connected' || state === 'completed') {
          if (status.value === 'reconnecting') {
            clearReconnectTimer()
            status.value = 'active'
          }
        } else if (state === 'failed') {
          fail('Connection failed')
        }
      }
    }
  }

  async function startCall(targetPeerId: string) {
    if (status.value !== 'idle') {
      console.warn('[voice] call attempt while already', status.value)
      return
    }
    if (!user.value) return
    if (String(targetPeerId) === String(user.value.id)) {
      error.value = 'Cannot call yourself'
      return
    }

    const callId = ++pendingCallId
    status.value = 'calling'
    remotePeerId.value = targetPeerId
    error.value = ''

    try {
      const [p, stream] = await Promise.all([ensurePeer(), getAudio()])
      if (callId !== pendingCallId) return

      const call = p.call(targetPeerId, stream)
      if (!call) { fail('Could not start call'); return }
      currentCall = call

      attachRemoteStream(call, callId)

      // Caller's 'stream' fires when the callee answers.
      call.on('stream', () => {
        if (callId !== pendingCallId) return
        if (status.value === 'calling') {
          clearRingTimer()
          status.value = 'active'
          startedAt.value = Date.now()
        }
      })

      // No-answer timeout.
      ringTimer = setTimeout(() => {
        if (status.value === 'calling' && callId === pendingCallId) {
          fail('No answer')
        }
      }, CALL_TIMEOUT_MS)
    } catch (e: any) {
      if (callId !== pendingCallId) return
      fail(e?.message ?? 'Could not start call')
    }
  }

  async function answerCall() {
    if (!incoming.value) return
    clearRingTimer()
    const { connection } = incoming.value
    incoming.value = null
    const callId = ++pendingCallId
    error.value = ''

    try {
      const stream = await getAudio()
      if (callId !== pendingCallId) { try { connection.close() } catch {}; return }
      currentCall = connection
      status.value = 'active'
      startedAt.value = Date.now()
      connection.answer(stream)
      attachRemoteStream(connection, callId)
    } catch (e: any) {
      try { connection.close() } catch {}
      fail(e?.message ?? 'Could not answer')
    }
  }

  function rejectCall() {
    clearRingTimer()
    try { incoming.value?.connection.close() } catch {}
    incoming.value = null
    if (status.value === 'ringing') status.value = 'idle'
  }

  function hangUp() {
    reset()
  }

  function toggleMute() {
    if (!localStream) return
    const tracks = localStream.getAudioTracks()
    const anyEnabled = tracks.some((t) => t.enabled)
    tracks.forEach((t) => (t.enabled = !anyEnabled))
    muted.value = !anyEnabled
  }

  async function switchMic(deviceId: string) {
    if (!navigator.mediaDevices?.getUserMedia) return
    try {
        const newStream = await navigator.mediaDevices.getUserMedia({
        audio: {
            deviceId: { exact: deviceId },
            echoCancellation: true,
            noiseSuppression: true,
        },
        video: false,
        })
        const newTrack = newStream.getAudioTracks()[0]
        if (!newTrack) throw new Error('No audio track in new stream')

        // Swap the track on the live peer connection (works mid-call)
        if (currentCall?.peerConnection) {
        const sender = currentCall.peerConnection
            .getSenders()
            .find((s) => s.track?.kind === 'audio')
        if (sender) await sender.replaceTrack(newTrack)
        }

        // Respect current mute state
        if (muted.value) newTrack.enabled = false

        // Stop the old stream's tracks
        if (localStream && localStream !== newStream) {
        localStream.getTracks().forEach((t) => t.stop())
        }
        localStream = newStream
        currentMicId.value = deviceId
        savePref(MIC_PREF_KEY, deviceId)
    } catch (e: any) {
        console.error('[voice] switchMic failed', e)
        if (e?.name === 'NotAllowedError') error.value = 'Microphone permission denied'
        else if (e?.name === 'OverconstrainedError') error.value = 'Microphone not available'
        else error.value = 'Could not switch microphone'
    }
    }

    async function setSpeaker(deviceId: string) {
    currentSpeakerId.value = deviceId
    savePref(SPEAKER_PREF_KEY, deviceId)

    if (!remoteAudio) {
        // Audio element not created yet (call hasn't started / no stream arrived) — remember for later
        pendingSpeakerId = deviceId
        return
    }
    if (!('setSinkId' in remoteAudio)) {
        error.value = 'Speaker selection is not supported in this browser'
        return
    }
    try {
        await (remoteAudio as any).setSinkId(deviceId)
    } catch (e: any) {
        console.error('[voice] setSinkId failed', e)
        error.value = 'Could not switch speaker'
    }
    }

  return {
    status, incoming, error, remotePeerId, muted, startedAt,
    currentMicId, currentSpeakerId,
    startCall, answerCall, rejectCall, hangUp, toggleMute,
    switchMic, setSpeaker,
    ensureRegistered, destroy,
    }
}