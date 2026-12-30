const te = new TextEncoder()
const td = new TextDecoder()

function b64encode(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!)
  return btoa(bin)
}

function b64decode(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s)
  const buffer = new ArrayBuffer(bin.length)
  const bytes = new Uint8Array(buffer)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

const HKDF_INFO = te.encode('kivo-message-v1')

export async function generateIdentity(): Promise<{ publicKey: string; privateKey: CryptoKey }> {
  const pair = await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits'])
  const publicRaw = await crypto.subtle.exportKey('raw', pair.publicKey)
  const privatePkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey)
  const privateKey = await crypto.subtle.importKey(
    'pkcs8', privatePkcs8, { name: 'X25519' }, false, ['deriveBits'],
  )
  return { publicKey: b64encode(publicRaw), privateKey }
}

async function importPublicKey(b64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', b64decode(b64), { name: 'X25519' }, false, [])
}

async function deriveAesKey(privateKey: CryptoKey, peerPublicKey: CryptoKey): Promise<CryptoKey> {
  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'X25519', public: peerPublicKey },
    privateKey,
    256,
  )
  const hkdfKey = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: HKDF_INFO },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export interface Envelope {
  iv: string  // base64
  ct: string  // base64
}

export interface MessagePayload {
  v: 2
  epk: string                          // ephemeral X25519 pubkey (base64, raw 32 bytes)
  envelopes: Record<string, Envelope>  // keyed by DEVICE id
}

export interface Recipient {
  deviceId: string
  publicKey: string
}

export async function encryptMessage(
  plaintext: string,
  recipients: Recipient[],
): Promise<MessagePayload> {
  if (!recipients.length) throw new Error('No recipients')

  const ephemeral = await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits'])
  const epkRaw = await crypto.subtle.exportKey('raw', ephemeral.publicKey)
  const epk = b64encode(epkRaw)

  const ptBytes = te.encode(plaintext)
  const envelopes: Record<string, Envelope> = {}

  for (const r of recipients) {
    const peerPub = await importPublicKey(r.publicKey)
    const aesKey = await deriveAesKey(ephemeral.privateKey, peerPub)
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, ptBytes)
    envelopes[r.deviceId] = { iv: b64encode(iv), ct: b64encode(ct) }
  }

  return { v: 2, epk, envelopes }
}

export async function decryptMessage(
  payload: MessagePayload,
  myDeviceId: string,
  myPrivateKey: CryptoKey,
): Promise<string> {
  const env = payload.envelopes[myDeviceId]
  if (!env) throw new Error('No envelope for this device')
  const epkPub = await importPublicKey(payload.epk)
  const aesKey = await deriveAesKey(myPrivateKey, epkPub)
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b64decode(env.iv) },
    aesKey,
    b64decode(env.ct),
  )
  return td.decode(pt)
}

export function isEncrypted(body: string): boolean {
  if (!body.startsWith('{')) return false
  try {
    const p = JSON.parse(body)
    return p && p.v === 2 && typeof p.epk === 'string' && p.envelopes && typeof p.envelopes === 'object'
  } catch {
    return false
  }
}