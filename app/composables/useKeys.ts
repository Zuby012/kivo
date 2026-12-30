import {
  generateIdentity, isEncrypted, decryptMessage,
  type MessagePayload,
} from '~/utils/crypto'
import { getStoredKey, setStoredKey, deleteStoredKey } from '~/utils/keydb'
import { getOrCreateDeviceId, getDeviceId, setDeviceId } from '~/utils/deviceId'

export interface DeviceKey {
  device_id: string
  public_key: string
}

// Cache: user_id → { devices, fetchedAt }
const peerDeviceCache = new Map<string, { devices: DeviceKey[]; fetchedAt: number }>()
const CACHE_TTL_MS = 5 * 60 * 1000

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
  const { user } = useAuth()
  const api = useApi()

  // Reactive so `useMessenger`'s auth callback can read it synchronously
  const myDeviceId = useState<string | null>('my-device-id', () => null)

  // ---------- My keys ----------

  /**
   * Ensure this device has a keypair and is registered with the server.
   * Called on every login. Generates keys if missing; uploads public key
   * on every run (idempotent upsert on the server).
   * Throws if the server POST fails after retry — caller should not start
   * the socket in that case (the socket handshake validates device_id).
   */
  async function ensureKeys(): Promise<void> {
    if (!user.value) return
    const userId = String(user.value.id)

    let stored = await getStoredKey(userId)
    if (!stored) {
        // First time this user logs in on this browser. Adopt the device_id
        // that was sent to the backend on the login request (or generate one
        // if this path is entered without a prior login attempt, e.g. session
        // restored from a refresh cookie).
        const { publicKey, privateKey } = await generateIdentity()
        stored = {
        device_id: getOrCreateDeviceId() || crypto.randomUUID(),
        publicKey,
        privateKey,
        name: detectDeviceName(),
        }
        await setStoredKey(userId, stored)
        setDeviceId(stored.device_id)   // keep localStorage in sync
        console.log('[keys] generated new device:', stored.device_id, stored.name)
    } else {
        // Keypair exists. Reconcile against localStorage.
        // Cases:
        //   - localStorage has same device_id → normal re-login, nothing to do
        //   - localStorage is empty or has a different value → localStorage was
        //     cleared (or generated a new id on a prior page load that was never
        //     followed by login). The keypair is tied to stored.device_id — the
        //     authoritative value — so restore localStorage to match.
        const localId = getDeviceId()
        if (localId !== stored.device_id) {
            console.log('[keys] reconciling device_id from keydb:', stored.device_id)
            setDeviceId(stored.device_id)
        }
    }

    myDeviceId.value = stored.device_id

    // Register with server (retry once on transient failure)
    let lastErr: unknown
    for (let attempt = 1; attempt <= 2; attempt++) {
        try {
        await api('/api/devices', {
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

  /**
   * Fetch a user's active device public keys. Cached for 5 min.
   * Returns [] if the user has no active devices registered.
   */
  async function getPeerDevices(userId: string, forceRefresh = false): Promise<DeviceKey[]> {
    const key = String(userId)
    if (!forceRefresh) {
      const cached = peerDeviceCache.get(key)
      if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
        return cached.devices
      }
    }
    const res = await api<{ devices: DeviceKey[] }>(`/api/devices/${key}/keys`)
    const devices = res.devices ?? []
    peerDeviceCache.set(key, { devices, fetchedAt: Date.now() })
    return devices
  }

  /**
   * Batch fetch for groups. Bypasses the cache — group sends are infrequent
   * and fetching fresh avoids stale-key surprises when members change devices.
   */
  async function getManyPeerDevices(userIds: string[]): Promise<Record<string, DeviceKey[]>> {
    if (!userIds.length) return {}
    const res = await api<{ keys: Record<string, DeviceKey[]> }>('/api/devices/keys', {
      method: 'POST',
      body: { user_ids: userIds },
    })
    const map = res.keys ?? {}
    // Ensure every requested id appears (empty array if missing)
    const out: Record<string, DeviceKey[]> = {}
    for (const id of userIds) out[String(id)] = map[String(id)] ?? []
    return out
  }

  // ---------- Decrypt ----------

  /**
   * Decrypt a stored body. Plaintext passes through unchanged (backwards
   * compat with pre-E2EE messages). Throws if ciphertext has no envelope
   * for this device (message sent before this device existed).
   */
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

  /** Remove this device's stored keys. Used when revoking the current device. */
  async function forgetThisDevice(): Promise<void> {
    if (!user.value) return
    await deleteStoredKey(String(user.value.id))
    myDeviceId.value = null
  }

  return {
    myDeviceId,           // reactive ref (read by useMessenger for handshake)
    ensureKeys,
    getMyDeviceId, getMyPublicKey, getMyPrivateKey,
    getPeerDevices, getManyPeerDevices,
    decryptBody,
    clearCaches, forgetThisDevice,
  }
}