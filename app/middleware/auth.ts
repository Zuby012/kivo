export default defineNuxtRouteMiddleware(async (to) => {
  // The access token lives in browser memory, so this runs client-side only
  if (import.meta.server) return

  const { ensureSession, isVerified, is_banned } = useAuth()

  // No access token (first visit, reload, new tab): ask Axum via the refresh cookie.
  // 401 means no cookie, or an expired or invalid one, so go to login.
  if (!(await ensureSession())) {
    return navigateTo({ path: '/login', query: { redirect: to.fullPath } })
  }

  // Check if the user is banned
  if (is_banned()) {
    return navigateTo('/banned')
  }

  // At least one of email or phone must be verified
  //=========uncomment to enforce verification when smtp and domain issues are sorted=========
  /*if (!isVerified.value && !to.meta.allowUnverified) {
    return navigateTo('/verify')
  }*/
})