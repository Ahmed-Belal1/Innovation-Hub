import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, GitFork, LoaderCircle, ScanSearch, X } from 'lucide-react'
import { request, explain, type Coverage, type Detail, type Key, type Suggestions } from './api'
import { Status } from './pages'
import { useResource } from './shared'

type RetryProps = { persona: Key; reload: () => void }
export function Retry({ persona, reload, reindex }: RetryProps & { reindex: boolean }) {
  const [waiting, setWaiting] = useState(false)
  const [failed, setFailed] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => {
    controller.current?.abort()
    window.clearTimeout(timer.current)
  }, [])

  async function retry() {
    if (!reindex) return reload()
    setWaiting(true)
    setFailed(false)
    controller.current = new AbortController()
    try {
      await request(persona, 'ideas/index/retry', 'POST', undefined, controller.current.signal)
      timer.current = window.setTimeout(() => { setWaiting(false); reload() }, 1200)
    } catch {
      setFailed(true)
      setWaiting(false)
    }
  }
  return <>
    {failed && <span>Could not start an update. </span>}
    <button className="text-link" type="button" disabled={waiting} onClick={retry}>
      {waiting ? 'Updating…' : 'Retry'}
    </button>
  </>
}

export function CoverageNote({ coverage, persona, reload }: RetryProps & { coverage: Coverage }) {
  if (coverage.indexed === coverage.eligible) return null
  return <div className="coverage-note" role="status">
    {coverage.indexed} of {coverage.eligible} eligible ideas included. <Retry persona={persona} reload={reload} reindex/>
  </div>
}

function Matches({ data, persona, reload, draft = false }: RetryProps & { data: Suggestions; draft?: boolean }) {
  const { state, coverage, items } = data
  if (state !== 'ready') return <div className="form-context" role="status">
    {state === 'pending' ? 'Preparing related ideas…'
      : draft ? 'Similarity check unavailable. You can still submit.' : 'Related ideas are unavailable.'}{' '}
    <Retry persona={persona} reload={reload} reindex={!draft || !coverage.indexed}/>
  </div>
  if (!items.length) return <p className="form-context">No other active ideas to compare yet.</p>
  return <>
    <CoverageNote coverage={coverage} persona={persona} reload={reload}/>
    <ol className="recommendations">
      {items.map(idea => <li key={idea.id}>
        <Link to={'/ideas/' + idea.id} target={draft ? '_blank' : undefined} rel={draft ? 'noopener' : undefined}>
          {idea.title}<ArrowUpRight size={16}/>
        </Link>
        {draft && <p>{idea.excerpt}</p>}
        <div className="row-end"><span>{idea.category}</span><Status value={idea.status}/></div>
      </li>)}
    </ol>
  </>
}

export function Related({ persona, path }: { persona: Key; path: string }) {
  const { data, error, reload } = useResource<Suggestions>(persona, path + '/related')
  const attempts = useRef(0)
  useEffect(() => {
    if (data?.state !== 'pending' || attempts.current >= 5) return
    const timer = window.setTimeout(() => { attempts.current++; reload() }, 1500)
    return () => window.clearTimeout(timer)
  }, [data, reload])
  return <section className="panel suggestions">
    <h2><GitFork size={18}/>Related Ideas</h2>
    {data ? <Matches data={data} persona={persona} reload={reload}/>
      : <p className="form-context" role="status">{error || 'Loading related ideas…'}{' '}
          {error && <Retry persona={persona} reload={reload} reindex={false}/>}
        </p>}
  </section>
}

type Draft = Pick<Detail, 'title'|'problem'|'solution'|'benefits'>

export function Similar({ draft, persona, saving }: { draft: Draft; persona: Key; saving: boolean }) {
  const [data, setData] = useState<Suggestions>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])

  async function check() {
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    setData(undefined)
    try {
      const response = await request<Suggestions>(persona, 'ideas/similar', 'POST', draft, controller.signal)
      if (!controller.signal.aborted) setData(response)
    } catch (e) {
      if (!controller.signal.aborted) setError(explain(e))
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  if (data || error) return <section className="panel suggestions draft-matches" aria-live="polite">
    <div className="row-end">
      <h2><ScanSearch size={18}/>Similar Ideas</h2>
      <button type="button" className="bare" aria-label="Close similar ideas" onClick={() => {
        setData(undefined); setError('')
      }}><X size={17}/></button>
    </div>
    {!!data?.items.length && <p className="form-context">Closest matches open in a new tab. You can still submit your idea.</p>}
    {data && <Matches data={data} persona={persona} reload={check} draft/>}
    {error && <p className="form-context">{error} <Retry persona={persona} reload={check} reindex={false}/></p>}
  </section>

  return <div className="check-draft">
    <button className="secondary" type="button" onClick={check} disabled={!draft.title.trim() || busy || saving}>
      {busy ? <><LoaderCircle className="animate-spin" size={17}/>Checking for similar ideas…</>
        : <><ScanSearch size={18}/>Check for Similar Ideas</>}
    </button>
    {!draft.title.trim() && <p>Enter a title to compare your draft.</p>}
  </div>
}
