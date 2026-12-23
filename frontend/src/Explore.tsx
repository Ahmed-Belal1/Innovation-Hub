import { Link, useSearchParams } from 'react-router-dom'
import { Search, X, ChevronLeft, ChevronRight, ThumbsUp, MessageSquare, UserRound, SearchX } from 'lucide-react'
import type { Card, Results, Workspace, Key } from './api'
import { Status, SubjectIcon } from './pages'
import { amount, Choice, date, initials, Pending, SubmitLink, useResource } from './shared'

export function IdeaCards({ items, from }: { items: Card[]; from: string }) {
  return <div className="idea-grid">
    {items.map(idea => <article className="panel idea-card" key={idea.id}>
      <div className="row-end">
        <div className="category"><SubjectIcon category={idea.category}/>{idea.category}</div>
        <Status value={idea.status}/>
      </div>
      <h2><Link className="stretched" to={'/ideas/' + idea.id} state={{ from }}>{idea.title}</Link></h2>
      <p className="excerpt">{idea.excerpt}</p>
      <div className="card-meta">
        <span className="mini-avatar">{initials(idea.author)}</span>
        <div className="byline"><strong>{idea.author}</strong><span>{idea.department} · {date(idea.created_at)}</span></div>
        <span className={'count ml-auto' + (idea.has_voted ? ' highlighted' : '')} aria-label={amount(idea.votes, 'vote')}>
          <ThumbsUp size={15}/>{idea.votes}
        </span>
        <span className="count" aria-label={amount(idea.comment_count, 'comment')}>
          <MessageSquare size={15}/>{idea.comment_count}
        </span>
      </div>
    </article>)}
  </div>
}

export function Pager({ result, change }: { result: Results; change: (page: number) => void }) {
  const pages = Math.ceil(result.total / result.limit)
  if (pages <= 1 && result.page === 1) return null
  return <div className="pager">
    <button className="square" aria-label="Previous page" disabled={result.page <= 1}
            onClick={() => change(Math.min(result.page - 1, pages || 1))}><ChevronLeft size={17}/></button>
    Page {result.page} of {pages || 1}
    <button className="square" aria-label="Next page" disabled={result.page >= pages}
            onClick={() => change(result.page + 1)}><ChevronRight size={17}/></button>
  </div>
}

function Matches({ query, persona, reset, page }: {
  query: URLSearchParams; persona: Key; reset: () => void; page: (p: number) => void
}) {
  const resource = useResource<Results>(persona, 'ideas?' + new URLSearchParams({ ...Object.fromEntries(query), limit:'8' }))
  const result = resource.data
  if (!result) return <Pending {...resource}/>
  return <>
    <div className="row-end results-heading">
      <h2 aria-live="polite">{amount(result.total, 'idea')}</h2>
      <Pager result={result} change={page}/>
    </div>
    {result.items.length ? <IdeaCards items={result.items} from={'/ideas?' + query.toString()}/>
      : <section className="panel placeholder">
          <SearchX size={30}/><h2>No ideas found</h2>
          <p>Try another keyword or remove a filter.</p>
          <button className="text-link" onClick={reset}>Clear all filters</button>
        </section>}
    {result.items.length > 0 && <div className="flex justify-end mt-5"><Pager result={result} change={page}/></div>}
  </>
}

export function Explore({ data }: { data: Workspace }) {
  const [params, set] = useSearchParams()
  const get = (name: string) => params.get(name) || ''
  function update(name: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    if (name !== 'page') next.delete('page')
    set(next, {replace: name !== 'page', preventScrollReset: true})
    if (name === 'page') window.scrollTo(0, 0)
  }
  const reset = () => set({}, {replace: true})
  return <>
    <div className="page-heading"><h1>Explore Ideas</h1><SubmitLink/></div>
    <div className="panel filters">
      <div className="filter-top">
        <div className="search">
          <Search size={18}/>
          <input aria-label="Search ideas" placeholder="Search titles, problems, solutions or benefits"
                 type="search" value={get('q')} maxLength={200} onChange={e => update('q', e.target.value)}/>
        </div>
        <button className="secondary" aria-pressed={get('mine') === 'true'}
                onClick={() => update('mine', get('mine') === 'true' ? '' : 'true')}>
          <UserRound size={16}/>My Ideas
        </button>
        <Choice label="Sort by" value={get('sort') || 'newest'} change={v => update('sort', v)} options={[
          {id:'newest',name:'Newest first'}, {id:'oldest',name:'Oldest first'}, {id:'most_upvoted',name:'Most upvoted'},
        ]}/>
      </div>
      <div className="filter-bottom">
        <Choice label="Category" prompt="All categories" value={get('category_id')} options={data.categories}
                change={v => update('category_id',v)}/>
        <Choice label="Department" prompt="All departments" value={get('department_id')} options={data.departments}
                change={v => update('department_id',v)}/>
        <Choice label="Status" prompt="All statuses" value={get('status')} options={data.stages.map(name => ({id:name,name}))}
                change={v => update('status',v)}/>
        <Choice label="Challenge" prompt="All challenges" value={get('challenge_id')}
                options={data.challenges.map(c => ({id:c.id,name:c.title}))} change={v => update('challenge_id',v)}/>
        <button type="button" className="text-link" aria-label="Clear all filters" onClick={reset}
                disabled={!params.size}><X size={15}/>Clear all</button>
      </div>
    </div>
    <Matches query={params} persona={data.active.key} reset={reset} page={p => update('page',String(p))}/>
  </>
}
