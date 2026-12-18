import { defineWebSocketHandler } from 'h3'

interface PeerState {
  upstream?: WebSocket
  ready: boolean
  pending: string[]
}

const peerStates = new WeakMap<object, PeerState>()

function stateFor(peer: object): PeerState {
  let s = peerStates.get(peer)
  if (!s) {
    s = { ready: false, pending: [] }
    peerStates.set(peer, s)
  }
  return s
}

const WS_OPEN = 1

/**
 * Open an upstream WebSocket. Cloudflare Workers cannot use `new WebSocket(url)`
 * — they use fetch + `Upgrade: websocket` and take the response's `.webSocket`.
 * Node (dev, Node 22+) uses the global WebSocket.
 */
async function openUpstream(url: string): Promise<WebSocket> {
  // Detect Workers via the WebSocketPair global, which is Workers-only.
  if (typeof (globalThis as any).WebSocketPair !== 'undefined') {
    const httpUrl = url.startsWith('wss://')
      ? 'https://' + url.slice('wss://'.length)
      : url.startsWith('ws://')
        ? 'http://' + url.slice('ws://'.length)
        : url
    const resp = await fetch(httpUrl, { headers: { Upgrade: 'websocket' } })
    const ws = (resp as any).webSocket as (WebSocket & { accept(): void }) | null
    if (!ws) throw new Error('upstream did not return a WebSocket')
    ws.accept()
    return ws
  }
  // Node / other runtimes
  return new WebSocket(url)
}

export default defineWebSocketHandler({
  async open(peer) {
    const config = useRuntimeConfig()
    const base = config.socketUrl
    if (!base) {
      console.error('[ws-proxy] runtimeConfig.socketUrl is not set')
      peer.close(1011, 'socket URL not configured')
      return
    }

    // socket.io v4 always uses this path + query for the WebSocket transport.
    // If your Axum backend mounts socket.io elsewhere, change the path here.
    const upstreamUrl = `${base.replace(/\/$/, '')}/socket.io/?EIO=4&transport=websocket`

    const s = stateFor(peer)

    let upstream: WebSocket
    try {
      upstream = await openUpstream(upstreamUrl)
    } catch (e) {
      console.error('[ws-proxy] failed to open upstream', e)
      peer.close(1011, 'upstream connection failed')
      return
    }

    s.upstream = upstream

    // Flush any client messages that arrived while upstream was opening.
    for (const text of s.pending) {
      try { upstream.send(text) } catch {}
    }
    s.pending = []
    s.ready = true

    // upstream → client
    upstream.addEventListener('message', (event: any) => {
      try {
        const data = event.data
        if (typeof data === 'string') {
          peer.send(data)
        } else if (data instanceof ArrayBuffer) {
          peer.send(new Uint8Array(data))
        } else if (ArrayBuffer.isView(data)) {
          const v = data as ArrayBufferView
          peer.send(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))
        }
      } catch (e) {
        console.warn('[ws-proxy] failed to relay upstream message', e)
      }
    })

    upstream.addEventListener('close', () => {
      try { peer.close() } catch {}
    })

    upstream.addEventListener('error', (e: any) => {
      console.error('[ws-proxy] upstream error', e)
      try { peer.close(1011, 'upstream error') } catch {}
    })
  },

  message(peer, message) {
    const s = stateFor(peer)
    // socket.io is text-only. If you ever need binary, use message.arrayBuffer()
    // and branch on its presence.
    const text = message.text()

    if (!s.ready || !s.upstream || s.upstream.readyState !== WS_OPEN) {
      s.pending.push(text)
      return
    }

    try {
      s.upstream.send(text)
    } catch (e) {
      console.warn('[ws-proxy] failed to relay client message', e)
    }
  },

  close(peer) {
    const s = stateFor(peer)
    if (s.upstream && s.upstream.readyState === WS_OPEN) {
      try { s.upstream.close() } catch {}
    }
    peerStates.delete(peer)
  },

  error(peer, error) {
    console.error('[ws-proxy] peer error', error)
  },
})