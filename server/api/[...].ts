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

//  return proxyRequest(event, `${config.apiBase}${event.path}`, {
    // These OVERRIDE any header of the same name sent by the browser,
    // so a visitor can never supply their own secret or address.
//    headers: {
//      'x-proxy-secret': config.proxySecret,
//      'x-real-ip': visitorIp,
//    },
//  })


  return proxyRequest(event, `${config.apiBase}${event.path}`, {
    // These OVERRIDE any header of the same name sent by the browser,
    // so a visitor can never supply their own secret or address.
    headers: {
      'x-proxy-secret': config.proxySecret,
      'x-real-ip': visitorIp,
    },
    // The Worker's fetch() to a Cloudflare-proxied origin (Render's onrender.com
    // is fronted by Cloudflare) fails with 403 / error code 1003 if the outbound
    // request carries a CF-Connecting-IP header. That header was added by
    // Cloudflare on the incoming request to this Worker; forwarding it to
    // another Cloudflare zone makes Cloudflare refuse the request.
    // Strip all cf-* headers from the outbound request.
    fetch: (input, init) => {
      const headers = new Headers(init?.headers)
      for (const key of [...headers.keys()]) {
        if (key.toLowerCase().startsWith('cf-')) headers.delete(key)
      }
      return fetch(input, { ...init, headers })
    },
  })

})