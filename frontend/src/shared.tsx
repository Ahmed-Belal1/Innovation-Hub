import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ChevronDown, Plus, RotateCw } from 'lucide-react'
import { explain, request, type Key } from './api'

type Leave = () => boolean
export const LeaveGuard = createContext<RefObject<Leave> | null>(null)

export function useDraft(dirty: boolean, saving: boolean) {
  const guard = useContext(LeaveGuard)!
  const saved = useRef(false)
  useEffect(() => {
    guard.current = () => saved.current || (!saving && (!dirty || window.confirm('Discard your unsaved changes?')))
    const unload = (event: BeforeUnloadEvent) => {
      if (!saved.current && (dirty || saving)) {
        event.preventDefault()
        event.returnValue = true
      }
    }
    window.addEventListener('beforeunload', unload)
    return () => {
      guard.current = () => true
      window.removeEventListener('beforeunload', unload)
    }
  }, [dirty, saving, guard])
  return () => { saved.current = true }
}

export function useResource<T>(key: Key, path: string) {
  const [record, setRecord] = useState<{ path: string; data: T }>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    request<T>(key, path, 'GET', undefined, controller.signal).then(data => {
      if (!controller.signal.aborted) setRecord({ path, data })
    }).catch(e => { if (!controller.signal.aborted) setError(explain(e)) })
    return () => controller.abort()
  }, [key, path, attempt])
  return { data: record?.path === path ? record.data : undefined, error,
    reload: () => { setRecord(undefined); setError(''); setAttempt(a => a + 1) } }
}

export function Pending({ error, reload }: { error: string; reload: () => void }) {
  return <div role="status" className="panel p-6 flex items-center gap-4 text-muted">
    {error || 'Loading…'}
    {error && <button className="text-link" onClick={reload}><RotateCw size={15}/>Retry</button>}
  </div>
}

export function date(value: string, time = false) {
  return new Date(value).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
    ...(time ? { hour: '2-digit', minute: '2-digit' } : {}),
  })
}

export const initials = (name: string) => name.split(' ').map(part => part[0]).join('').slice(0, 2)
export const amount = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's')

export function SubmitLink({ challenge }: { challenge?: number }) {
  return <Link className="primary" to={challenge ? '/submit?challenge_id=' + challenge : '/submit'}>
    <Plus size={18}/>Submit Idea
  </Link>
}

export function ReturnLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link className="return-link" to={to}><ArrowLeft size={16}/>{children}</Link>
}

export function Choice({ label, value, change, options, prompt, id, invalid = false }: {
  label: string; value: string; change: (value: string) => void; options: {id: number | string; name: string}[]
  prompt?: string; id?: string; invalid?: boolean
}) {
  return <div className="choice">
    <select id={id} aria-label={label} value={value} aria-invalid={invalid}
            title={options.find(item => String(item.id) === value)?.name || prompt}
            aria-describedby={invalid ? id + '-error' : undefined}
            onChange={event => change(event.target.value)}>
      {prompt && <option value="">{prompt}</option>}
      {options.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select>
    <ChevronDown size={15} />
  </div>
}
