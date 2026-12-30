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

    // Ensure this device has an identity.
    //
    // Two situations can leave `myDeviceId` unset when an API call fires:
    //  1. Legacy device — the user logged in before the `X-Device-Id` header
    //     existed, so `ensureKeys()` never ran and there's no keypair or
    //     device_id anywhere.
    //  2. Page-load race — a component's onMounted fires an API call while
    //     the plugin's `ensureKeys()` is still in flight, so `myDeviceId`
    //     hasn't been set yet even though the plugin did start it.
    //
    // In both cases: generate the keypair (if missing), register the device
    // with the server, then continue the original request with the header.
    if (!keys.myDeviceId.value) {
      try {
        await keys.ensureKeys()
      } catch (e) {
        console.error('[api] could not ensure device identity:', e)
        // Continue without the header — if the backend accepts the request
        // anyway, great; if it returns 401, the handling below kicks in.
      }
    }

    const headers: Record<string, string> = {
      ...opts.headers,
      Authorization: `Bearer ${access_token.value}`,
    }

    if (keys.myDeviceId.value) {
      headers['X-Device-Id'] = keys.myDeviceId.value
    }

    const call = () => $fetch<T>(url, { ...opts, headers })

    try {
      return await call()
    } catch (e: any) {
      const status = e?.response?.status ?? e?.statusCode
      const body = e?.data as { error?: string } | undefined

      if (status === 401 && body?.error === 'device revoked') {
        await wipeRevokedDevice()
        throw new Error('Device revoked')
      }

      if (status === 401 && (await refresh())) {
        return call()
      }

      throw e
    }
  }
}