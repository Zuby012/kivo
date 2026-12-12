import type { User } from '~/composables/useAuth'

// First + last name, else nickname, else username
export function displayName(u: User): string {
  const full = [u.first_name, u.last_name].filter(Boolean).join(' ')
  return full || u.nickname || u.username
}