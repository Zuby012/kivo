import tailwindcss from "@tailwindcss/vite";
import sqlocal from 'sqlocal/vite'

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  ssr: true,

  modules: ['@nuxt/icon'],
  runtimeConfig: {
    apiBase: process.env.API_BASE || 'http://localhost:8080',
    proxySecret: process.env.PROXY_SECRET || 'your-secret-key',
    socketUrl: process.env.NUXT_PUBLIC_SOCKET_URL,
  },
  nitro: {
    experimental: {
      websocket: true,
    },
  },
  app: {
    head: {
      title: 'Kivo',
      htmlAttrs: { lang: 'en' },
      meta: [
        // viewport-fit=cover lets env(safe-area-inset-*) work on notched phones
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'theme-color', content: '#062C30' },
      ],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    },
  },
  css: ['~/assets/css/main.css'],
  vite: {
    plugins: [
      tailwindcss(),
      sqlocal(),
    ],
  },
  routeRules: {
    '/**': {
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
      },
    },
  },
})