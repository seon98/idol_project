export const categories = {
  free: '자유 이야기',
  review: '공연 후기',
  fanart: '팬아트',
  info: '정보',
} as const
export type Category = keyof typeof categories
export const eventKinds = {
  comeback: '컴백',
  concert: '공연',
  broadcast: '방송',
  birthday: '생일',
  other: '기타',
} as const
export type EventKind = keyof typeof eventKinds
export function mediaUrl(path: string) {
  const base = import.meta.env.VITE_API_BASE_URL || '/api/v1'
  return /^https?:\/\//.test(base)
    ? new URL(path, new URL(base).origin).href
    : path
}
