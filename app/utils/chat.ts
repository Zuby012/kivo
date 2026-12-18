// 9:24 PM today, "Yesterday", a weekday within the week, otherwise "Dec 3"
export function formatChatTime(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''

  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((startOfDay(new Date()) - startOfDay(d)) / 86_400_000)

  if (days <= 0) return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  if (days === 1) return 'Yesterday'
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: 'short' })
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

// Day separator label for the conversation view.
//   Today          → "Today"
//   Yesterday      → "Yesterday"
//   2–6 days ago   → weekday name (e.g. "Tuesday")
//   7+ days ago    → DD/MMM/YY with abbreviated month (e.g. "15/Jan/26")
export function formatDayLabel(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''

  const today = new Date()
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate())
  const days = Math.round(
    (startOfDay(today).getTime() - startOfDay(d).getTime()) / 86_400_000,
  )

  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: 'long' })

  const day = String(d.getDate()).padStart(2, '0')
  const month = d.toLocaleDateString(undefined, { month: 'short' }) // "Jan"
  const year = String(d.getFullYear()).slice(-2)
  return `${day}/${month}/${year}`
}