import { isIP } from 'node:net'

const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
])

function copyHeaders(input: unknown, cb: (name: string, value: string) => void) {
  if (input instanceof Headers) {
    input.forEach((value, name) => cb(name, value))
  } else if (input && typeof input === 'object') {
    for (const [name, value] of Object.entries(input as Record<string, unknown>)) {
      if (typeof value === 'string') cb(name, value)
      else if (Array.isArray(value)) cb(name, value.join(', '))
    }
  }
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig(event)

  if (!config.proxySecret || !config.apiBase) {
    throw createError({ statusCode: 500, statusMessage: 'API proxy is not configured' })
  }

  const cloudflareIp = getRequestHeader(event, 'cf-connecting-ip')?.trim()
  const visitorIp =
    cloudflareIp && isIP(cloudflareIp) ? cloudflareIp : (getRequestIP(event) ?? '')

  const targetUrl = `${config.apiBase}${event.path}`
  const targetHost = new URL(targetUrl).host

  // Build outbound headers ourselves.
  const outgoing = new Headers()
  copyHeaders(getProxyRequestHeaders(event), (name, value) => {
    const lower = name.toLowerCase()
    if (HOP_BY_HOP.has(lower)) return
    if (lower.startsWith('cf-')) return        // Render's Cloudflare refuses CF-* (403)
    if (lower === 'host') return               // wrong Host -> Cloudflare 1003
    if (lower === 'content-length') return     // body is re-read below
    outgoing.set(name, value)
  })

  // Cloudflare's edge (incl. Render's) routes by Host — must be the upstream's host.
  outgoing.set('host', targetHost)

  // Our own headers override anything the client sent.
  outgoing.set('x-proxy-secret', String(config.proxySecret))
  outgoing.set('x-real-ip', visitorIp)

  const method = event.method
  const hasBody = method !== 'GET' && method !== 'HEAD'
  const rawBody = hasBody ? await readRawBody(event, false) : undefined

  const res = await fetch(targetUrl, {
    method,
    headers: outgoing,
    body: rawBody ? (rawBody as BodyInit) : undefined,
    redirect: 'manual',
  })

  setResponseStatus(event, res.status, res.statusText || undefined)

  // Forward response headers except framing/encoding ones.
  res.headers.forEach((value, key) => {
    const lower = key.toLowerCase()
    if (HOP_BY_HOP.has(lower)) return
    if (lower === 'content-encoding' || lower === 'content-length') return
    if (lower === 'set-cookie') return // handled individually below
    setResponseHeader(event, key, value)
  })

  // Multiple Set-Cookie headers must be preserved individually (the refresh
  // cookie from /api/auth/login depends on this).
  const getSetCookie = (res.headers as any).getSetCookie
  const cookies: string[] =
    typeof getSetCookie === 'function' ? (getSetCookie.call(res.headers) as string[]) : []
  for (const cookie of cookies) {
    appendResponseHeader(event, 'set-cookie', cookie)
  }

  return send(event, new Uint8Array(await res.arrayBuffer()))
})