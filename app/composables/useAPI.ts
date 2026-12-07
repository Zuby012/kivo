export const useApi = () => {
  const { access_token, ensureSession, refresh } = useAuth()

  return async <T>(url: string, opts: Record<string, any> = {}): Promise<T> => {
    if (!(await ensureSession())) {
      await navigateTo('/login')
      throw new Error('Not signed in')
    }

    const call = () =>
      $fetch<T>(url, {
        ...opts,
        headers: { ...opts.headers, Authorization: `Bearer ${access_token.value}` },
      })

    try {
      return await call()
    } catch (e: any) {
      const status = e?.response?.status ?? e?.statusCode
      if (status === 401 && (await refresh())) return call() // retry once
      throw e
    }
  }
}