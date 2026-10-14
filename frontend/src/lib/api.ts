import type { Page, Tokens } from './types'

const BASE = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '')
const KEY = 'stage.session'
const listeners = new Set<() => void>()
let session: Tokens | null = null
try {
  const stored = JSON.parse(sessionStorage.getItem(KEY) || 'null')
  if (
    typeof stored?.access_token === 'string' &&
    typeof stored?.refresh_token === 'string'
  )
    session = stored
} catch {
  /* A blocked or corrupt browser store starts an anonymous session. */
}

export function getSession() {
  return session
}
export function subscribeSession(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export function setSession(value: Tokens | null) {
  session = value
  try {
    if (value) sessionStorage.setItem(KEY, JSON.stringify(value))
    else sessionStorage.removeItem(KEY)
  } catch {
    /* Memory-only fallback. */
  }
  listeners.forEach((listener) => listener())
}

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function raw(path: string, options: RequestInit = {}) {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 15000)
  try {
    return await fetch(BASE + path, { ...options, signal: controller.signal })
  } catch {
    throw new ApiError(
      0,
      '서버에 연결할 수 없습니다. 잠시 후 다시 시도해주세요.',
    )
  } finally {
    window.clearTimeout(timer)
  }
}

async function result<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    let message =
      typeof data?.detail === 'string'
        ? data.detail
        : '요청을 처리하지 못했습니다.'
    if (Array.isArray(data?.detail))
      message = '입력한 정보의 형식과 길이를 확인해주세요.'
    if (response.status === 401)
      message = '로그인 정보를 확인하거나 다시 로그인해주세요.'
    throw new ApiError(response.status, message)
  }
  return data as T
}

let refreshing: Promise<void> | null = null
async function refreshSession() {
  if (!refreshing) {
    const original = session
    refreshing = (async () => {
      if (!original) throw new ApiError(401, '로그인이 필요합니다.')
      try {
        const tokens = await result<Tokens>(
          await raw('/auth/refresh', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refresh_token: original.refresh_token }),
          }),
        )
        // An in-flight refresh must not restore a logged-out or replaced session.
        if (session?.refresh_token === original.refresh_token)
          setSession(tokens)
      } catch (error) {
        if (
          error instanceof ApiError &&
          error.status === 401 &&
          session?.refresh_token === original.refresh_token
        )
          setSession(null)
        throw error
      }
    })().finally(() => {
      refreshing = null
    })
  }
  return refreshing
}

async function authorizedResponse(
  path: string,
  options: RequestInit = {},
  authenticated = true,
): Promise<Response> {
  const headers = new Headers(options.headers)
  if (options.body && !(options.body instanceof FormData))
    headers.set('Content-Type', 'application/json')
  const requestedToken = authenticated ? session?.access_token : undefined
  if (authenticated && session)
    headers.set('Authorization', 'Bearer ' + session.access_token)
  let response = await raw(path, { ...options, headers })
  if (response.status === 401 && authenticated && session) {
    if (session.access_token === requestedToken) await refreshSession()
    if (session) {
      headers.set('Authorization', 'Bearer ' + session.access_token)
      response = await raw(path, { ...options, headers })
      if (response.status === 401) setSession(null)
    }
  }
  return response
}

export async function api<T>(
  path: string,
  options: RequestInit = {},
  authenticated = true,
): Promise<T> {
  return result<T>(await authorizedResponse(path, options, authenticated))
}

export async function photoBlob(url: string): Promise<Blob> {
  const prefix = new URL(BASE, window.location.origin).pathname.replace(
    /\/$/,
    '',
  )
  if (!url.startsWith(prefix + '/media/'))
    throw new ApiError(0, '올바르지 않은 사진 주소입니다.')
  const response = await authorizedResponse(url.slice(prefix.length), {}, true)
  if (!response.ok) await result<void>(response)
  return response.blob()
}

export function json(method: string, data?: unknown): RequestInit {
  return {
    method,
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  }
}
export function query(
  params: Record<string, string | number | undefined | null>,
) {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '')
      search.set(key, String(value))
  })
  return '?' + search.toString()
}

export async function allItems<T>(path: string): Promise<T[]> {
  const items: T[] = []
  let offset = 0
  while (true) {
    const page = await api<Page<T>>(
      path +
        (path.includes('?') ? '&' : '?') +
        query({ limit: 100, offset }).slice(1),
      {},
      true,
    )
    items.push(...page.items)
    offset += page.items.length
    if (offset >= page.total || !page.items.length) return items
  }
}
