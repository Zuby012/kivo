import tailwindcss from "@tailwindcss/vite";

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  ssr: true,
  routeRules: {
    '/api/**': { proxy: `${process.env.API_BASE ?? 'http://localhost:8080'}/api/**` },
    '/auth/**': { proxy: `${process.env.API_BASE ?? 'http://localhost:8080'}/api/auth/**` },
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
    ],
  },
})
