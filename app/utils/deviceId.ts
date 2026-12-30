const STORAGE_KEY = 'kivo-device-id'

export function getDeviceId(): string | null {
  if (!import.meta.client) return null
  try { return localStorage.getItem(STORAGE_KEY) } catch { return null }
}

export function getOrCreateDeviceId(): string {
  if (!import.meta.client) return ''
  let id = getDeviceId()
  if (!id) {
    id = crypto.randomUUID()
    try { localStorage.setItem(STORAGE_KEY, id) } catch {}
  }
  return id
}

export function setDeviceId(id: string): void {
  if (!import.meta.client) return
  try { localStorage.setItem(STORAGE_KEY, id) } catch {}
}

export function clearDeviceId(): void {
  if (!import.meta.client) return
  try { localStorage.removeItem(STORAGE_KEY) } catch {}
}