// First + last name, else nickname, else username
export function displayName(u: {
  first_name?: string | null
  last_name?: string | null
  nickname?: string | null
  username: string
}): string {
  const full = [u.first_name, u.last_name].filter(Boolean).join(' ')
  return full || u.nickname || u.username
}