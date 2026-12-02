export const useApi = () => {
  const { accessToken, tokenValid, refresh } = useAuth()

  return async <T>(url: string, opts: Record<string, any> = {}): Promise<T> => {
    if (!tokenValid()) await refresh()

    const call = () =>
      $fetch<T>(url, {
        ...opts,
        headers: { ...opts.headers, Authorization: `Bearer ${accessToken.value}` },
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