import { useQuery } from '@tanstack/react-query'
import { allItems, api } from './api'
import { useAuth } from './auth-context'
import type { Artist, Post, PublicUser } from './types'

export function useFollows() {
  const { authenticated } = useAuth()
  return useQuery({
    queryKey: ['follows'],
    queryFn: () => allItems<Artist>('/users/me/follows'),
    enabled: authenticated,
    staleTime: 30000,
  })
}
export function useLikes() {
  const { authenticated } = useAuth()
  return useQuery({
    queryKey: ['likes'],
    queryFn: () => allItems<Post>('/users/me/likes'),
    enabled: authenticated,
    staleTime: 30000,
  })
}
export function useAuthor(id: number) {
  return useQuery({
    queryKey: ['author', id],
    queryFn: () => api<PublicUser>(`/users/${id}`),
    retry: false,
    staleTime: 300000,
  })
}
export function useArtist(id: number | null | undefined) {
  return useQuery({
    queryKey: ['artist', id],
    queryFn: () => api<Artist>(`/artists/${id}`),
    enabled: !!id,
    retry: false,
    staleTime: 300000,
  })
}
export function date(value: string) {
  return new Intl.DateTimeFormat('ko-KR', {
    month: 'short',
    day: 'numeric',
  }).format(new Date(value))
}
