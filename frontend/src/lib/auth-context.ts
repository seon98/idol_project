import { createContext, useContext } from 'react'
import type { User } from './types'
interface Auth {
  user: User | undefined
  authenticated: boolean
  loading: boolean
  error: Error | null
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  forget: () => void
}
export const AuthContext = createContext<Auth | null>(null)
export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('AuthProvider is missing')
  return value
}
