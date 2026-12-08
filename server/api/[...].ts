import { isIP } from 'node:net'

export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event)

  if (!config.proxySecret || !config.apiBase) {
    throw createError({ statusCode: 500, statusMessage: 'API proxy is not configured' })
  }

  // The visitor's address as THIS server sees it.
  // Cloudflare writes cf-connecting-ip itself (Render sits behind Cloudflare).
  // During local development there is no such header, so the socket address is used.
  const cloudflareIp = getRequestHeader(event, 'cf-connecting-ip')?.trim()
  const visitorIp =
    cloudflareIp && isIP(cloudflareIp) ? cloudflareIp : (getRequestIP(event) ?? '')

  return proxyRequest(event, `${config.apiBase}${event.path}`, {
    // These OVERRIDE any header of the same name sent by the browser,
    // so a visitor can never supply their own secret or address.
    headers: {
      'x-proxy-secret': config.proxySecret,
      'x-real-ip': visitorIp,
    },
  })
})