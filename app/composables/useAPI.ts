import { wipeRevokedDevice } from '~/utils/revocation'
import { useKeys } from '~/composables/useKeys'

export const useApi = () => {
  const { access_token, ensureSession, refresh } = useAuth()
  const keys = useKeys()

  return async <T>(url: string, opts: Record<string, any> = {}): Promise<T> => {
    if (!(await ensureSession())) {
      await navigateTo('/login')
      throw new Error('Not signed in')
    }

    const headers: Record<string, string> = {
      ...opts.headers,
      Authorization: `Bearer ${access_token.value}`,
    }

    // Device identity header. Present on every call once `ensureKeys()` has
    // run. The backend rejects authenticated calls without it (except the
    // bootstrapping auth endpoints).
    if (keys.myDeviceId.value) {
      headers['X-Device-Id'] = keys.myDeviceId.value
    }

    const call = () => $fetch<T>(url, { ...opts, headers })

    try {
      return await call()
    } catch (e: any) {
      const status = e?.response?.status ?? e?.statusCode
      const body = e?.data as { error?: string } | undefined

      // Device revoked — wipe everything and force logout. Do NOT retry;
      // every subsequent call would also 401.
      if (status === 401 && body?.error === 'device revoked') {
        await wipeRevokedDevice()
        throw new Error('Device revoked')
      }

      // Normal 401 — try to refresh the token and retry once
      if (status === 401 && (await refresh())) {
        return call()
      }

      throw e
    }
  }
}