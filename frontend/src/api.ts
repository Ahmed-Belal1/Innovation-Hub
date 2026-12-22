export type Key = 'employee' | 'manager'
export type Persona = { key: Key; name: string; role: string; department: string }
type Lookup = { id: number; name: string }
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
type Preview = { ideas: number; contributors: number; recent: Idea[]; challenges: Challenge[] }
export type Workspace = Bootstrap & Preview & { evaluations?: number }

export async function loadWorkspace(key: Key, signal: AbortSignal): Promise<Workspace> {
  async function read<T>(path: string): Promise<T> {
    const response = await fetch('/api/' + path, {
      headers: { 'X-Demo-Persona': key }, signal, cache: 'no-store',
    })
    if (!response.ok) throw new Error('Unavailable')
    return response.json()
  }
  const [health, bootstrap, preview, manager] = await Promise.all([
    read<{ status: string; database: string }>('health'),
    read<Bootstrap>('bootstrap'),
    read<Preview>('preview'),
    key === 'manager' ? read<{ evaluations: number }>('management/preview') : undefined,
  ])
  if (health.status !== 'ok' || health.database !== 'ready' || bootstrap.active.key !== key ||
      !bootstrap.fictional) throw new Error('Invalid demo workspace')
  return { ...bootstrap, ...preview, ...manager }
}
