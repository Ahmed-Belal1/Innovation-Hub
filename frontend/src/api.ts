export type Key = 'employee' | 'manager'
export type Persona = { key: Key; name: string; role: string; department: string }
export type Lookup = { id: number; name: string }
type Bootstrap = {
  fictional: true
  active: Persona
  personas: Persona[]
  departments: Lookup[]
  categories: Lookup[]
  stages: string[]
}
type Idea = { id: number; title: string; author: string; department: string; category: string; status: string }
export type Challenge = { id: number; title: string; status: string; objective: string; submissions: number }
export type Brief = Challenge & { description: string; category: string; category_id: number }
export type Preview = { ideas: number; contributors: number; recent: Idea[]; challenges: Challenge[] }
export type Workspace = Bootstrap & Preview

export type Card = Idea & {
  excerpt: string; created_at: string; votes: number; comment_count: number
  is_author: boolean; has_voted: boolean; read_only: boolean; challenge_id: number | null
}
export type Coverage = { indexed: number; eligible: number }
export type Suggestions = {
  items: Card[]; state: 'ready' | 'pending' | 'unavailable'; coverage: Coverage
}
export type Results = {
  total: number; page: number; limit: number; items: Card[]
  effective_mode: 'keyword' | 'semantic'; fallback: 'unavailable' | 'index' | null; coverage: Coverage | null
}
export type Detail = Card & {
  problem: string; solution: string; benefits: string; challenge: Brief | null
  history: { status: string; actor: string; created_at: string }[]
  comments: { id: number; author: string; body: string; created_at: string }[]
}

export class RequestError extends Error {
  constructor(message: string, public fields: Record<string, string> = {}, public status?: number) { super(message) }
}

export async function request<T>(key: Key, path: string, method = 'GET', payload?: unknown, signal?: AbortSignal,
                                 timeoutMs = 10_000): Promise<T> {
  const response = await fetch('/api/' + path, {
    method, cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
    headers: { 'X-Demo-Persona': key, ...(payload ? { 'Content-Type': 'application/json' } : {}) },
    body: payload ? JSON.stringify(payload) : undefined,
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new RequestError(error.message || 'The API is unavailable. Please retry.', error.field_errors, response.status)
  }
  return response.json()
}

export const explain = (error: unknown) => error instanceof RequestError
  ? error.message : 'Unable to reach the server. Check the connection and retry.'

export async function loadWorkspace(key: Key, signal: AbortSignal): Promise<Workspace> {
  async function read<T>(path: string): Promise<T> {
    return request<T>(key, path, 'GET', undefined, signal)
  }
  const [health, bootstrap, preview] = await Promise.all([
    read<{ status: string; database: string }>('health'),
    read<Bootstrap>('bootstrap'),
    read<Preview>('preview'),
  ])
  if (health.status !== 'ok' || health.database !== 'ready' || bootstrap.active.key !== key ||
      !bootstrap.fictional) throw new Error('Invalid demo workspace')
  return { ...bootstrap, ...preview }
}
