export default defineNuxtRouteMiddleware(async (to) => {
  // The access token lives in browser memory, so the check runs client-side
  if (import.meta.server) return

  const { user, tokenValid, refresh, isVerified } = useAuth()

  // Authenticated + JWT still valid? If not, try the refresh cookie once.
  if (!user.value || !tokenValid()) {
    const ok = await refresh()
    if (!ok) return navigateTo({ path: '/login', query: { redirect: to.fullPath } })
  }

  // Authorized: at least one of email or phone verified
  if (!isVerified.value && !to.meta.allowUnverified) {
    return navigateTo('/verify')
  }
})