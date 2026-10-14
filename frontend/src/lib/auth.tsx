import { AuthContext as Context } from './auth-context'
import { useEffect, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, getSession, json, setSession, subscribeSession } from './api'
import type { Tokens, User } from './types'

export function AuthProvider({ children }: { children: ReactNode }) {
  const authenticated = useSyncExternalStore(
    subscribeSession,
    () => !!getSession(),
  )
  const cache = useQueryClient()
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => api<User>('/users/me', {}, true),
    enabled: authenticated,
    retry: false,
    staleTime: 60000,
  })
  useEffect(() => {
    if (!authenticated)
      cache.removeQueries({
        predicate: (q) =>
          [
            'me',
            'follows',
            'likes',
            'private-posts',
            'notifications',
            'my-events',
            'events',
            'my-lounges',
            'passport',
            'admin-overview',
            'reports',
            'audit',
            'blocks',
          ].includes(String(q.queryKey[0])),
      })
  }, [authenticated, cache])
  const forget = () => {
    setSession(null)
    cache.clear()
  }
  const login = async (email: string, password: string) => {
    const tokens = await api<Tokens>(
      '/auth/login',
      json('POST', { email, password }),
      false,
    )
    cache.clear()
    setSession(tokens)
    await cache.fetchQuery({
      queryKey: ['me'],
      queryFn: () => api<User>('/users/me', {}, true),
    })
  }
  const logout = async () => {
    await api('/auth/logout', json('POST'), true)
    forget()
  }
  return (
    <Context.Provider
      value={{
        user: authenticated ? me.data : undefined,
        authenticated,
        loading: authenticated && me.isPending,
        error: authenticated ? me.error : null,
        login,
        logout,
        forget,
      }}
    >
      {children}
    </Context.Provider>
  )
}
