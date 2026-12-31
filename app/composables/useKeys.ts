import {
  generateIdentity, isEncrypted, decryptMessage,
  type MessagePayload,
} from '~/utils/crypto'
import { getStoredKey, setStoredKey, deleteStoredKey } from '~/utils/keydb'

export interface DeviceKey {
  device_id: string
  public_key: string
}

// Cache: user_id → { devices, fetchedAt }
const peerDeviceCache = new Map<string, { devices: DeviceKey[]; fetchedAt: number }>()
const CACHE_TTL_MS = 5 * 60 * 1000

// Deduplicates concurrent ensureKeys() calls.
let ensureInFlight: Promise<void> | null = null

function detectDeviceName(): string {
  if (!import.meta.client) return 'Device'
  const ua = navigator.userAgent
  const browser =
    ua.includes('Firefox') ? 'Firefox' :
    ua.includes('Edg/') ? 'Edge' :
    ua.includes('Chrome') ? 'Chrome' :
    ua.includes('Safari') ? 'Safari' :
    'Browser'
  const os =
    /iPhone|iPad|iPod/.test(ua) ? 'iOS' :
    ua.includes('Android') ? 'Android' :
    ua.includes('Mac') ? 'macOS' :
    ua.includes('Win') ? 'Windows' :
    ua.includes('Linux') ? 'Linux' :
    'Unknown'
  return `${browser} · ${os}`
}

export const useKeys = () => {
  const { user, access_token, ensureSession, refresh } = useAuth()

  // Deliberately NOT useApi(): useApi() calls useKeys() to read myDeviceId and
  // run ensureKeys(), so calling useApi() here would recurse infinitely:
  // useApi → useKeys → useApi → … → "Maximum call stack size exceeded".
  async function authedFetch<T>(url: string, opts: Record<string, any> = {}): Promise<T> {
    if (!(await ensureSession())) {
        await navigateTo('/login')
        throw new Error('Not signed in')
    }
    const call = () => {
        const headers: Record<string, string> = {
        ...opts.headers,
        Authorization: `Bearer ${access_token.value}`,
        }
        // GET /api/devices/:id/keys and POST /api/devices/keys require the
        // device header. POST /api/devices (register) is a bootstrapping
        // endpoint and ignores it — including it there is harmless.
        if (myDeviceId.value) headers['X-Device-Id'] = myDeviceId.value
        return $fetch<T>(url, { ...opts, headers })
    }
    try {
        return await call()
    } catch (e: any) {
        const status = e?.response?.status ?? e?.statusCode
        if (status === 401 && (await refresh())) return call()
        throw e
    }
  }

  // Reactive so `useMessenger`'s auth callback can read it synchronously
  const myDeviceId = useState<string | null>('my-device-id', () => null)

  // ---------- My keys ----------

  async function ensureKeys(): Promise<void> {
    if (!user.value) return

    // Deduplicate: if another call is already running, join it instead of
    // generating a second keypair in parallel.
    if (ensureInFlight) return ensureInFlight

    ensureInFlight = (async () => {
      const userId = String(user.value!.id)

      let stored = await getStoredKey(userId)
      if (!stored) {
        const { publicKey, privateKey } = await generateIdentity()
        stored = {
            // Always a fresh UUID. Do NOT reuse localStorage's kivo-device-id here —
            // that value belongs to whoever logged in last on this browser (possibly
            // a different user), and reusing it causes a device_id conflict on the
            // server (POST /api/devices 403 → 401 device_revoked → forced logout).
            device_id: crypto.randomUUID(),
            publicKey,
            privateKey,
            name: detectDeviceName(),
        }
        await setStoredKey(userId, stored)
        setDeviceId(stored.device_id)   // keep localStorage synced to this user's device
        console.log('[keys] generated new device:', stored.device_id, stored.name)
      } else {
        const localId = getDeviceId()
        if (localId !== stored.device_id) {
            console.log('[keys] reconciling device_id from keydb:', stored.device_id)
            setDeviceId(stored.device_id)
        }
      }

      myDeviceId.value = stored.device_id

      let lastErr: unknown
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          await authedFetch('/api/devices', {
            method: 'POST',
            body: {
              device_id: stored.device_id,
              public_key: stored.publicKey,
              name: stored.name,
            },
          })
          return
        } catch (e) {
          lastErr = e
          if (attempt < 2) await new Promise((r) => setTimeout(r, 1000))
        }
      }
      throw lastErr ?? new Error('Could not register device with server')
    })().finally(() => {
      ensureInFlight = null
    })

    return ensureInFlight
  }

  async function getMyDeviceId(): Promise<string> {
    if (!user.value) throw new Error('Not signed in')
    if (myDeviceId.value) return myDeviceId.value
    const stored = await getStoredKey(String(user.value.id))
    if (!stored) throw new Error('No keypair on this device')
    myDeviceId.value = stored.device_id
    return stored.device_id
  }

  async function getMyPublicKey(): Promise<string> {
    if (!user.value) throw new Error('Not signed in')
    const stored = await getStoredKey(String(user.value.id))
    if (!stored) throw new Error('No keypair on this device')
    return stored.publicKey
  }

  async function getMyPrivateKey(): Promise<CryptoKey> {
    if (!user.value) throw new Error('Not signed in')
    const stored = await getStoredKey(String(user.value.id))
    if (!stored) throw new Error('No keypair on this device')
    return stored.privateKey
  }

  // ---------- Peer keys ----------

  async function getPeerDevices(userId: string, forceRefresh = false): Promise<DeviceKey[]> {
    const key = String(userId)
    if (!forceRefresh) {
      const cached = peerDeviceCache.get(key)
      if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
        return cached.devices
      }
    }
    const res = await authedFetch<{ devices: DeviceKey[] }>(`/api/devices/${key}/keys`)
    const devices = res.devices ?? []
    peerDeviceCache.set(key, { devices, fetchedAt: Date.now() })
    return devices
  }

  async function getManyPeerDevices(userIds: string[]): Promise<Record<string, DeviceKey[]>> {
    if (!userIds.length) return {}
    const res = await authedFetch<{ keys: Record<string, DeviceKey[]> }>('/api/devices/keys', {
      method: 'POST',
      body: { user_ids: userIds },
    })
    const map = res.keys ?? {}
    const out: Record<string, DeviceKey[]> = {}
    for (const id of userIds) out[String(id)] = map[String(id)] ?? []
    return out
  }

  // ---------- Decrypt ----------

  async function decryptBody(body: string): Promise<string> {
    if (!body) return ''
    if (!isEncrypted(body)) return body
    if (!user.value) throw new Error('Not signed in')
    const payload = JSON.parse(body) as MessagePayload
    const deviceId = await getMyDeviceId()
    const privateKey = await getMyPrivateKey()
    return decryptMessage(payload, deviceId, privateKey)
  }

  // ---------- Cleanup ----------

  function clearCaches() {
    peerDeviceCache.clear()
    myDeviceId.value = null
  }

  async function forgetThisDevice(): Promise<void> {
    if (!user.value) return
    await deleteStoredKey(String(user.value.id))
    myDeviceId.value = null
  }

  return {
    myDeviceId,
    ensureKeys,
    getMyDeviceId, getMyPublicKey, getMyPrivateKey,
    getPeerDevices, getManyPeerDevices,
    decryptBody,
    clearCaches, forgetThisDevice,
  }
}