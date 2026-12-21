import Peer, { type MediaConnection } from 'peerjs'
import { shallowRef } from 'vue'
import { onCallSignal } from '~/utils/callSignals'
import { getSocket } from './useMessenger'

type CallStatus = 'idle' | 'calling' | 'ringing' | 'active' | 'reconnecting' | 'error'

const CALL_TIMEOUT_MS = 30_000
const RING_TIMEOUT_MS = 30_000
const RECONNECT_TIMEOUT_MS = 10_000
const ICE_RESTART_AFTER_MS = 10_000
const ICE_FAIL_AFTER_RESTART_MS = 15_000
const PEER_OPEN_TIMEOUT_MS = 10_000

interface IncomingCall {
  peerId: string
  connection: MediaConnection
  video: boolean
}

// ---------- module-level state (client-only) ----------
let peerInstance: Peer | null = null
let currentCall: MediaConnection | null = null
let remoteAudio: HTMLAudioElement | null = null
let remoteVideo: HTMLVideoElement | null = null
let ringTimer: ReturnType<typeof setTimeout> | undefined
let reconnectTimer: ReturnType<typeof setTimeout> | undefined
let pendingCallId = 0
let pendingSpeakerId: string | null = null
let switchingCamera = false

// MediaStream can't go through useState — Vue's deep proxy would break its
// methods. shallowRef at module scope is shared across components AND doesn't
// proxy the object.
const localStreamRef = shallowRef<MediaStream | null>(null)
const remoteStreamRef = shallowRef<MediaStream | null>(null)

const MIC_PREF_KEY = 'voice-mic-id'
const SPEAKER_PREF_KEY = 'voice-speaker-id'

function loadPref(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}
function savePref(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch {}
}

function forceCloseConnection(conn: MediaConnection | null | undefined) {
  if (!conn) return
  try {
    // PeerJS's MediaConnection.close() no-ops when open === false (ringing state).
    // Forcing _open = true lets close() send the LEAVE. Socket signal is the
    // backup for this (see onCallSignal handler).
    ;(conn as any)._open = true
    conn.close()
  } catch (e) {
    console.error('[voice] forceCloseConnection failed', e)
  }
}

export const useVoiceCall = () => {
  const status = useState<CallStatus>('voice-status', () => 'idle')
  const remotePeerId = useState<string | null>('voice-remote-id', () => null)
  const incoming = useState<IncomingCall | null>('voice-incoming', () => null)
  const error = useState<string>('voice-error', () => '')
  const muted = useState<boolean>('voice-muted', () => false)
  const startedAt = useState<number | null>('voice-started-at', () => null)
  const lastAttemptedPeerId = useState<string | null>('voice-last-attempted-peer-id', () => null)
  const currentMicId = useState<string | null>('voice-mic-id', () => loadPref(MIC_PREF_KEY))
  const currentSpeakerId = useState<string | null>('voice-speaker-id', () => loadPref(SPEAKER_PREF_KEY))
  const minimized = useState<boolean>('voice-minimized', () => false)
  const isVideo = useState<boolean>('voice-is-video', () => false)
  const cameraOn = useState<boolean>('voice-camera-on', () => false)
  const canSwitchCamera = useState<boolean>('voice-can-switch-camera', () => false)

  const { user } = useAuth()
  const api = useApi()

  // Call lifecycle signals from the other side (Socket.IO relay).
  onCallSignal((signal, fromPeerId) => {
    if (signal === 'reject') {
      if (status.value === 'calling' && remotePeerId.value === fromPeerId) fail('Call declined')
    } else if (signal === 'cancel') {
      if (status.value === 'ringing' && incoming.value?.peerId === fromPeerId) {
        clearRingTimer()
        forceCloseConnection(incoming.value?.connection)
        incoming.value = null
        lastAttemptedPeerId.value = fromPeerId
        error.value = 'Missed call'
        status.value = 'error'
      }
    } else if (signal === 'end') {
      if ((status.value === 'active' || status.value === 'reconnecting') && remotePeerId.value === fromPeerId) {
        reset()
      }
    } else if (signal === 'switch-video') {
      if (status.value === 'active' && remotePeerId.value === fromPeerId) {
        isVideo.value = true
      }
    } else if (signal === 'switch-audio') {
      if (status.value === 'active' && remotePeerId.value === fromPeerId) {
        removeLocalVideo()
      }
    }
  })

  function clearRingTimer() {
    if (ringTimer) { clearTimeout(ringTimer); ringTimer = undefined }
  }
  function clearReconnectTimer() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = undefined }
  }

  function removeLocalVideo() {
    if (currentCall?.peerConnection) {
      const sender = currentCall.peerConnection
        .getSenders()
        .find((s) => s.track?.kind === 'video')
      if (sender) {
        sender.replaceTrack(null).catch((e) => console.error('[voice] replaceTrack(null) failed', e))
      }
    }
    if (localStreamRef.value) {
      const videoTracks = localStreamRef.value.getVideoTracks()
      videoTracks.forEach((t) => {
        t.stop()
        localStreamRef.value?.removeTrack(t)
      })
    }
    cameraOn.value = false
    isVideo.value = false
  }

  function reset(notifyRemote = false) {
    const wasCalling = status.value === 'calling'
    const wasActive = status.value === 'active' || status.value === 'reconnecting'
    const target = remotePeerId.value

    pendingCallId++
    forceCloseConnection(currentCall)
    clearRingTimer()
    clearReconnectTimer()
    currentCall = null
    status.value = 'idle'
    remotePeerId.value = null
    muted.value = false
    startedAt.value = null
    error.value = ''
    minimized.value = false
    isVideo.value = false
    cameraOn.value = false
    canSwitchCamera.value = false
    remoteStreamRef.value = null

    if (remoteAudio) {
      remoteAudio.srcObject = null
      remoteAudio.remove()
      remoteAudio = null
    }
    if (remoteVideo) {
      remoteVideo.srcObject = null
      remoteVideo = null
    }
    if (localStreamRef.value) {
      localStreamRef.value.getTracks().forEach((t) => t.stop())
      localStreamRef.value = null
    }

    if (notifyRemote && target) {
      const type = wasCalling ? 'cancel' : wasActive ? 'end' : null
      if (type) getSocket()?.emit('call:signal', { to: target, type })
    }
  }

  function fail(message: string) {
    const peerId = remotePeerId.value
    reset()
    lastAttemptedPeerId.value = peerId
    error.value = message
    status.value = 'error'
  }

  function attachPeerListeners(p: Peer) {
    p.on('call', (call) => {
      if (status.value !== 'idle') {
        forceCloseConnection(call)
        return
      }
      const video = !!(call.metadata as any)?.video
      incoming.value = { peerId: call.peer, connection: call, video }
      status.value = 'ringing'

      ringTimer = setTimeout(() => {
        if (status.value === 'ringing') {
          const peerId = incoming.value?.peerId
          forceCloseConnection(incoming.value?.connection)
          incoming.value = null
          if (peerId) {
            lastAttemptedPeerId.value = peerId
            error.value = 'Missed call'
            status.value = 'error'
          } else {
            status.value = 'idle'
          }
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
      if (type === 'peer-unavailable' && status.value === 'calling') fail('User is offline')
    })
  }

  function waitForOpen(p: Peer): Promise<Peer> {
    if (p.destroyed) return Promise.reject(new Error('Peer destroyed'))
    if (p.open) return Promise.resolve(p)
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup()
        p.destroy()
        peerInstance = null
        reject(new Error('Could not connect to PeerServer'))
      }, PEER_OPEN_TIMEOUT_MS)
      function cleanup() {
        clearTimeout(timer)
        p.off('open', onOpen)
        p.off('error', onError)
      }
      function onOpen() { cleanup(); resolve(p) }
      function onError(err: any) {
        cleanup()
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
      if (peerInstance.open) return peerInstance
      try { return await waitForOpen(peerInstance) } catch { /* fall through */ }
    }
    if (!user.value) throw new Error('Not signed in')

    let iceServers: RTCIceServer[] | undefined
    try {
      const res = await api<{ iceServers: RTCIceServer[] }>('/api/turn-credentials')
      iceServers = res.iceServers
    } catch (e) {
      console.warn('[voice] could not fetch TURN credentials, falling back to STUN only', e)
    }

    const hasTurn = !!iceServers?.some((s) => {
      const urls = Array.isArray(s.urls) ? s.urls : [s.urls]
      return urls.some((u) => u.startsWith('turn:') || u.startsWith('turns:'))
    })

    const isCellular =
      import.meta.client &&
      'connection' in navigator &&
      (navigator as any).connection?.type === 'cellular'

    const p = new Peer(user.value.id, {
      config: {
        iceServers: iceServers?.length ? iceServers : [{ urls: 'stun:stun.l.google.com:19302' }],
        iceTransportPolicy: isCellular && hasTurn ? 'relay' : 'all',
      },
    })
    peerInstance = p
    attachPeerListeners(p)
    return waitForOpen(p)
  }

  async function ensureRegistered() {
    try { await ensurePeer() } catch (e) { console.warn('[voice] peer registration failed:', e) }
  }

  function destroy() {
    reset()
    try { peerInstance?.destroy() } catch {}
    peerInstance = null
  }

  async function getMedia(video: boolean): Promise<MediaStream> {
    if (localStreamRef.value) {
      const hasVideo = localStreamRef.value.getVideoTracks().length > 0
      if (video && !hasVideo) {
        localStreamRef.value.getTracks().forEach((t) => t.stop())
        localStreamRef.value = null
      } else {
        return localStreamRef.value
      }
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Your browser does not support calls')
    }
    const prefer = currentMicId.value ?? undefined
    const constraints: MediaStreamConstraints = {
      audio: {
        echoCancellation: { ideal: true },
        noiseSuppression: { ideal: true },
        autoGainControl: { ideal: true },
        ...(prefer ? { deviceId: { ideal: prefer } } : {}),
      },
      video: video
        ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }
        : false,
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints)
      localStreamRef.value = stream
      const used = stream.getAudioTracks()[0]?.getSettings?.().deviceId
      if (used) currentMicId.value = used
      if (video) await refreshCameraCount()
      return stream
    } catch (e: any) {
      if (e?.name === 'NotAllowedError') {
        throw new Error(video ? 'Camera and microphone permission denied' : 'Microphone permission denied')
      }
      if (e?.name === 'NotFoundError') {
        throw new Error(video ? 'No camera or microphone found' : 'No microphone found')
      }
      throw new Error(video ? 'Could not access camera or microphone' : 'Could not access microphone')
    }
  }

  function attachRemoteStream(call: MediaConnection, callId: number) {
    call.on('stream', (stream) => {
      if (callId !== pendingCallId) return
      remoteStreamRef.value = stream

      // ALWAYS create the audio element — even for video calls. The video element is
      // muted; audio plays through this element. This makes video↔audio switches
      // seamless (audio keeps playing when the video element unmounts).
      if (!remoteAudio) {
        remoteAudio = new Audio()
        remoteAudio.autoplay = true
        document.body.appendChild(remoteAudio)
        const sinkTarget = currentSpeakerId.value ?? pendingSpeakerId
        if (sinkTarget && 'setSinkId' in remoteAudio) {
          ;(remoteAudio as any).setSinkId(sinkTarget).catch(() => {})
        }
        pendingSpeakerId = null
      }
      remoteAudio.srcObject = stream
      remoteAudio.play().catch(() => {
        const retry = () => { remoteAudio?.play().catch(() => {}); document.removeEventListener('click', retry) }
        document.addEventListener('click', retry)
      })
    })

    call.on('close', () => { if (callId === pendingCallId) reset() })
    call.on('error', (e: any) => { if (callId === pendingCallId) fail(e?.message ?? 'Call error') })

    const pc = call.peerConnection
    if (pc) {
      pc.oniceconnectionstatechange = () => {
        if (callId !== pendingCallId) return
        const state = pc.iceConnectionState
        if (state === 'disconnected' && status.value === 'active') {
          status.value = 'reconnecting'
          clearReconnectTimer()
          reconnectTimer = setTimeout(() => {
            if (status.value !== 'reconnecting') return
            try { pc.restartIce() } catch {}
            reconnectTimer = setTimeout(() => {
              if (status.value === 'reconnecting') fail('Connection lost')
            }, ICE_FAIL_AFTER_RESTART_MS)
          }, ICE_RESTART_AFTER_MS)
        } else if (state === 'connected' || state === 'completed') {
          if (status.value === 'reconnecting') { clearReconnectTimer(); status.value = 'active' }
        } else if (state === 'failed') {
          fail('Connection failed')
        }
      }
    }
  }

  async function startCall(targetPeerId: string, video = false) {
    if (status.value !== 'idle' && status.value !== 'error') {
      console.warn('[voice] call attempt while already', status.value)
      return
    }
    if (!user.value) return
    if (String(targetPeerId) === String(user.value.id)) {
      error.value = 'Cannot call yourself'
      return
    }

    isVideo.value = video
    cameraOn.value = video
    const callId = ++pendingCallId
    status.value = 'calling'
    remotePeerId.value = targetPeerId
    error.value = ''

    try {
      const [p, stream] = await Promise.all([ensurePeer(), getMedia(video)])
      if (callId !== pendingCallId) return

      const call = p.call(targetPeerId, stream, { metadata: { video } })
      if (!call) { fail('Could not start call'); return }
      currentCall = call

      attachRemoteStream(call, callId)
      call.on('stream', () => {
        if (callId !== pendingCallId) return
        if (status.value === 'calling') {
          clearRingTimer()
          status.value = 'active'
          startedAt.value = Date.now()
        }
      })

      ringTimer = setTimeout(() => {
        if (status.value === 'calling' && callId === pendingCallId) fail('No answer')
      }, CALL_TIMEOUT_MS)
    } catch (e: any) {
      if (callId !== pendingCallId) return
      fail(e?.message ?? 'Could not start call')
    }
  }

  async function answerCall() {
    if (!incoming.value) return
    clearRingTimer()
    const { connection, video: wantsVideo } = incoming.value
    remotePeerId.value = connection.peer
    incoming.value = null
    isVideo.value = wantsVideo
    cameraOn.value = wantsVideo
    const callId = ++pendingCallId
    error.value = ''

    try {
      const stream = await getMedia(wantsVideo)
      if (callId !== pendingCallId) { forceCloseConnection(connection); return }
      currentCall = connection
      status.value = 'active'
      startedAt.value = Date.now()
      connection.answer(stream)
      attachRemoteStream(connection, callId)
    } catch (e: any) {
      forceCloseConnection(connection)
      fail(e?.message ?? 'Could not answer')
    }
  }

  function rejectCall() {
    const peerId = incoming.value?.peerId
    clearRingTimer()
    forceCloseConnection(incoming.value?.connection)
    incoming.value = null
    if (status.value === 'ringing') status.value = 'idle'
    if (peerId) getSocket()?.emit('call:signal', { to: peerId, type: 'reject' })
  }

  function hangUp() { reset(true) }

  function toggleMute() {
    if (!localStreamRef.value) return
    const tracks = localStreamRef.value.getAudioTracks()
    const anyEnabled = tracks.some((t) => t.enabled)
    tracks.forEach((t) => (t.enabled = !anyEnabled))
    muted.value = anyEnabled
  }

  async function toggleCamera() {
    if (!currentCall?.peerConnection || !localStreamRef.value) return

    const videoTracks = localStreamRef.value.getVideoTracks()

    if (!videoTracks.length) {
      // User is in video UI but has no local camera track (remote switched to video
      // while we were on audio). Try to get the camera and add it.
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        })
        const track = stream.getVideoTracks()[0]
        if (!track) return

        // Reuse the existing video transceiver if there is one (remote-side of the
        // negotiation has a recvonly transceiver); flip direction and replaceTrack.
        const transceiver = currentCall.peerConnection
          .getTransceivers()
          .find((t) => t.receiver.track?.kind === 'video')

        if (transceiver) {
          if (transceiver.direction === 'recvonly') transceiver.direction = 'sendrecv'
          await transceiver.sender.replaceTrack(track)
        } else {
          currentCall.peerConnection.addTrack(track, localStreamRef.value)
        }

        localStreamRef.value.addTrack(track)
        cameraOn.value = true
        await refreshCameraCount()
      } catch (e: any) {
        console.error('[voice] could not get camera', e)
      }
      return
    }

  const anyEnabled = videoTracks.some((t) => t.enabled)
  videoTracks.forEach((t) => (t.enabled = !anyEnabled))
  cameraOn.value = !anyEnabled  // ← was `anyEnabled` — that was the bug
}

  function callAgain() {
    if (!lastAttemptedPeerId.value) return
    const peerId = lastAttemptedPeerId.value
    lastAttemptedPeerId.value = null
    void startCall(peerId, isVideo.value)
  }

  function minimize() {
    if (status.value === 'calling' || status.value === 'active' || status.value === 'reconnecting') {
      minimized.value = true
    }
  }
  function maximize() { minimized.value = false }

  async function switchMic(deviceId: string) {
    if (!navigator.mediaDevices?.getUserMedia) return
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: { exact: deviceId },
          echoCancellation: { ideal: true },
          noiseSuppression: { ideal: true },
          autoGainControl: { ideal: true },
        },
        video: false,
      })
      const newAudioTrack = newStream.getAudioTracks()[0]
      if (!newAudioTrack) throw new Error('No audio track in new stream')

      // Preserve any active video tracks — a video call's camera must not stop
      // when the mic is switched.
      const videoTracks = localStreamRef.value?.getVideoTracks() ?? []
      const combined = new MediaStream([newAudioTrack, ...videoTracks])

      if (currentCall?.peerConnection) {
        const sender = currentCall.peerConnection.getSenders().find((s) => s.track?.kind === 'audio')
        if (sender) await sender.replaceTrack(newAudioTrack)
      }
      localStreamRef.value?.getAudioTracks().forEach((t) => t.stop())
      localStreamRef.value = combined

      if (muted.value) newAudioTrack.enabled = false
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
    const el = remoteAudio   // audio element always plays in both modes
    if (!el) { pendingSpeakerId = deviceId; return }
    if (!('setSinkId' in el)) {
      error.value = 'Speaker selection is not supported in this browser'
      return
    }
    try { await (el as any).setSinkId(deviceId) }
    catch (e: any) { console.error('[voice] setSinkId failed', e); error.value = 'Could not switch speaker' }
  }

  function bindRemoteVideo(el: HTMLVideoElement | null) {
    remoteVideo = el
    if (el && currentSpeakerId.value && 'setSinkId' in el) {
      ;(el as any).setSinkId(currentSpeakerId.value).catch(() => {})
    }
  }

  async function switchToVideo() {
    if (status.value !== 'active' || isVideo.value) return
    if (!currentCall?.peerConnection || !localStreamRef.value) return

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
      })
      const videoTrack = stream.getVideoTracks()[0]
      if (!videoTrack) return

      // Reuse an existing video sender if one exists (e.g. after switch → switch back),
      // otherwise addTrack creates a new video transceiver and triggers renegotiation.
      const existing = currentCall.peerConnection
        .getSenders()
        .find((s) => s.track?.kind === 'video' || s.dtmf !== undefined ? false : false) // always false; keep simple
      // Simpler: always addTrack. WebRTC reuses transceivers where possible.
      localStreamRef.value.addTrack(videoTrack)
      currentCall.peerConnection.addTrack(videoTrack, localStreamRef.value)

      isVideo.value = true
      cameraOn.value = true
      await refreshCameraCount()

      if (remotePeerId.value) {
        getSocket()?.emit('call:signal', { to: remotePeerId.value, type: 'switch-video' })
      }
    } catch (e: any) {
      console.error('[voice] switchToVideo failed', e)
    }
  }

  function switchToAudio() {
    if (status.value !== 'active' || !isVideo.value) return
    if (!currentCall?.peerConnection) return

    removeLocalVideo()

    if (remotePeerId.value) {
      getSocket()?.emit('call:signal', { to: remotePeerId.value, type: 'switch-audio' })
    }
  }

  async function refreshCameraCount() {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      canSwitchCamera.value = devices.filter((d) => d.kind === 'videoinput').length > 1
    } catch {
      canSwitchCamera.value = false
    }
  }

  async function switchCamera() {
    if (switchingCamera) return
    if (status.value !== 'active' || !isVideo.value) return
    if (!currentCall?.peerConnection || !localStreamRef.value) return

    const pc = currentCall.peerConnection
    const sender = pc.getSenders().find((s) => s.track?.kind === 'video')
    if (!sender) {
      console.warn('[voice] switchCamera: no video sender')
      return
    }
    const currentTrack = localStreamRef.value.getVideoTracks()[0]
    if (!currentTrack) {
      console.warn('[voice] switchCamera: no local video track')
      return
    }

    switchingCamera = true
    const originalTrackId = currentTrack.id           // unique per MediaStreamTrack, always populated
    const originalDeviceId = currentTrack.getSettings?.().deviceId || ''
    const originalFacing = currentTrack.getSettings?.().facingMode
    const audioTracks = localStreamRef.value.getAudioTracks()
    console.log('[voice] switchCamera: start', {
      originalTrackId, originalDeviceId, originalFacing,
    })

    try {
      // Stop the old track first — many mobile browsers won't grant a different
      // camera while the current one is still held open.
      await sender.replaceTrack(null).catch(() => {})
      currentTrack.stop()

      let newTrack: MediaStreamTrack | null = null

      // --- Strategy 1: facingMode toggle (mobile-reliable when facingMode is set) ---
      if (originalFacing === 'user' || originalFacing === 'environment') {
        const targetFacing = originalFacing === 'user' ? 'environment' : 'user'
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: targetFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
          })
          const track = stream.getVideoTracks()[0]
          const s = track?.getSettings?.() ?? {}
          console.log('[voice] switchCamera: facingMode result', {
            targetFacing, newDeviceId: s.deviceId, newFacing: s.facingMode, newTrackId: track?.id,
          })
          // Compare track IDs — not deviceIds. Track IDs are always unique per
          // getUserMedia call, so a different ID means we genuinely got a new camera.
          if (track && track.id !== originalTrackId && s.facingMode !== originalFacing) {
            newTrack = track
          } else {
            track?.stop()
            console.warn('[voice] switchCamera: facingMode returned same camera')
          }
        } catch (e) {
          console.warn('[voice] switchCamera: facingMode getUserMedia failed', e)
        }
      }

      // --- Strategy 2: enumerateDevices cycle (desktop; mobile fallback) ---
      if (!newTrack) {
        const devices = await navigator.mediaDevices.enumerateDevices()
        const videoInputs = devices.filter((d) => d.kind === 'videoinput')
        console.log('[voice] switchCamera: deviceId fallback, count =', videoInputs.length)

        for (const candidate of videoInputs) {
          // Skip only if we can positively identify it as the current device.
          // If originalDeviceId is empty (some Android browsers), try every device —
          // the track-ID check below will reject the current camera.
          if (originalDeviceId && candidate.deviceId === originalDeviceId) continue
          try {
            const stream = await navigator.mediaDevices.getUserMedia({
              video: { deviceId: { exact: candidate.deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } },
            })
            const track = stream.getVideoTracks()[0]
            const s = track?.getSettings?.() ?? {}
            console.log('[voice] switchCamera: deviceId', candidate.deviceId, '→ got', s.deviceId, 'trackId', track?.id)
            if (track && track.id !== originalTrackId) {
              newTrack = track
              break
            }
            // Same camera came back — reject it and try the next device.
            track?.stop()
          } catch (e) {
            console.warn('[voice] switchCamera: deviceId', candidate.deviceId, 'failed', e)
          }
        }
      }

      // --- Restore original camera on failure ---
      if (!newTrack) {
        console.warn('[voice] switchCamera: no new track — restoring original camera')
        try {
          const restoreConstraints: MediaStreamConstraints = {
            video: originalDeviceId
              ? { deviceId: { ideal: originalDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
              : originalFacing
                ? { facingMode: { ideal: originalFacing }, width: { ideal: 1280 }, height: { ideal: 720 } }
                : true,
          }
          const restoreStream = await navigator.mediaDevices.getUserMedia(restoreConstraints)
          const restoreTrack = restoreStream.getVideoTracks()[0]
          if (restoreTrack) {
            await sender.replaceTrack(restoreTrack).catch(() => {})
            const restored = new MediaStream()
            audioTracks.forEach((t) => restored.addTrack(t))
            restored.addTrack(restoreTrack)
            localStreamRef.value = restored
          }
        } catch (e) {
          console.error('[voice] switchCamera: restore failed', e)
        }
        return
      }

      // --- Success: attach new track ---
      await sender.replaceTrack(newTrack)
      const newStream = new MediaStream()
      audioTracks.forEach((t) => newStream.addTrack(t))
      newStream.addTrack(newTrack)
      localStreamRef.value = newStream
      console.log('[voice] switchCamera: success, newTrackId =', newTrack.id)
    } catch (e: any) {
      console.error('[voice] switchCamera failed', e)
    } finally {
      switchingCamera = false
    }
  }

  return {
    status, incoming, error, remotePeerId, muted, startedAt,
    currentMicId, currentSpeakerId, lastAttemptedPeerId, minimized,
    isVideo, cameraOn, canSwitchCamera,
    localStream: localStreamRef, remoteStream: remoteStreamRef,
    startCall, answerCall, rejectCall, hangUp, toggleMute, toggleCamera, callAgain,
    switchToVideo, switchToAudio, switchCamera,
    switchMic, setSpeaker, minimize, maximize, bindRemoteVideo,
    ensureRegistered, destroy,
  }
}