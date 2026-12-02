export const useLastLogin = () => {
  const last = ref<string | null>(null)

  onMounted(() => {
    try { last.value = localStorage.getItem('last_login_method') } catch {}
  })

  function remember(method: string) {
    try { localStorage.setItem('last_login_method', method) } catch {}
  }

  return { last, remember }
}