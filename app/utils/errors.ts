// Server sends { error: "message" }. Nitro's own error body has error: true,
// so only trust strings.
export function apiErrorMessage(
  e: any,
  fallback = 'Something went wrong. Please try again.',
): string {
  const msg = e?.data?.error
  return typeof msg === 'string' && msg ? msg : fallback
}