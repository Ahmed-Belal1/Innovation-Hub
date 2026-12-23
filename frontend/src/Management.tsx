import { useEffect } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { ChartColumn, ChevronRight, Clock3, Flag, Grid2X2, ListChecks, Search, X } from 'lucide-react'
import type { Workspace } from './api'
import { Status } from './pages'
import { amount, Choice, date, Pending, useResource } from './shared'
import { priorities, queueUrl, type QueueRow } from './managementTypes'
import { Analytics } from './Analytics'
import { Matrix } from './Matrix'
import { IdeaReview } from './IdeaReview'
import './management.css'

const tabs = [
  {key:'overview', label:'Overview', icon:ChartColumn, url:'/manage'},
  {key:'queue', label:'Review queue', icon:ListChecks, url:queueUrl()},
  {key:'matrix', label:'Prioritization', icon:Grid2X2, url:'/manage?tab=matrix'},
]

export default function Management({ data, id }: { data: Workspace; id: string }) {
  const [params] = useSearchParams()
  const active = tabs.find(t => t.key===params.get('tab')) ?? tabs[0]
  useEffect(()=>{ window.scrollTo(0,0) },[active.key])
  if (id) return <IdeaReview id={id} persona={data.active.key}/>
  return <div className="management">
    <h1>Innovation Management</h1>
    <nav aria-label="Innovation management" className="management-tabs">
      {tabs.map(({key,label,icon:Icon,url}) =>
        <Link key={key} to={url} aria-current={active.key===key ? 'page' : undefined}><Icon size={17}/>{label}</Link>)}
    </nav>
    {active.key==='matrix' ? <Matrix persona={data.active.key}/> :
      active.key==='queue' ? <Queue data={data}/> : <Analytics persona={data.active.key}/>}
  </div>
}

function Queue({ data }: {data: Workspace}) {
  const [params,setParams] = useSearchParams()
  const query = new URLSearchParams(params)
  query.delete('tab')
  const value = (key:string) => query.get(key) || ''
  const update = (key:string, next:string) => {
    if (next) query.set(key,next)
    else query.delete(key)
    setParams({tab:'queue',...Object.fromEntries(query)},{replace:true})
  }
  const resource = useResource<QueueRow[]>(data.active.key,'management/ideas?' + query)
  const rows = resource.data
  const reset = () => setParams({tab:'queue'},{replace:true})
  return <>
    <div className="panel filters queue-controls">
      <div className="queue-top">
        <div className="search"><Search size={18}/>
          <input type="search" aria-label="Search review queue" placeholder="Search ideas or authors"
                 maxLength={200} value={value('q')} onChange={e=>update('q',e.target.value)}/>
        </div>
        <Choice label="Sort queue" value={value('sort') || 'queue'} change={v=>update('sort',v)}
                options={[{id:'queue',name:'Review order'},{id:'newest',name:'Newest first'},
                  {id:'stage',name:'Stage'},{id:'priority',name:'Priority first'},
                  {id:'score',name:'Highest score'},{id:'author',name:'Group by author'}]}/>
      </div>
      <div className="filter-bottom">
        <Choice label="Stage" prompt="All stages" options={data.stages.map(name=>({id:name,name}))}
                value={value('status')} change={v=>update('status',v)}/>
        <Choice label="Category" prompt="All categories" options={data.categories}
                value={value('category_id')} change={v=>update('category_id',v)}/>
        <Choice label="Department" prompt="All departments" options={data.departments}
                value={value('department_id')} change={v=>update('department_id',v)}/>
        <Choice label="Priority" prompt="All priorities" value={value('priority')} change={v=>update('priority',v)}
                options={[...priorities.map(name=>({id:name,name})),{id:'unscored',name:'Not evaluated'}]}/>
        <button className="text-link" disabled={!query.size} onClick={reset}><X size={15}/>Clear all</button>
      </div>
    </div>
    {!rows ? <Pending {...resource}/> : <>
      <div className="row-end results-heading"><h2 aria-live="polite">{amount(rows.length,'idea')}</h2>
        <span className="small-label">{rows.filter(r=>!r.evaluation).length} without evaluation</span>
      </div>
      {rows.length ? <div className="panel review-table">
        <div className="queue-line queue-columns" aria-hidden="true">
          <span>Idea / category</span><span>Author / department</span><span>Submitted</span>
          <span>Stage</span><span>Evaluation</span><span>Priority</span>
        </div>
        {rows.map(row=><QueueItem row={row} key={row.id}/>)}
      </div> : <div className="panel empty-review">No matching ideas. <button className="text-link" onClick={reset}>Clear filters</button></div>}
    </>}
  </>
}

function QueueItem({ row }: {row: QueueRow}) {
  const location = useLocation()
  const score = row.evaluation
  return <Link className="queue-line queue-item" to={'/manage/'+row.id} state={{from:location.pathname+location.search}}>
    <div className="queue-title"><strong>{row.title}</strong>
      <small>{row.category}{row.is_author && ' · Your idea'}</small>
      {row.status==='Pilot' && row.review_on &&
        <small className="pilot-due"><Clock3 size={13}/>{row.pilot_owner} · Review {date(row.review_on+'T00:00:00')}</small>}
    </div>
    <div className="queue-author">{row.author}<small>{row.department}</small></div>
    <time dateTime={row.created_at}>{date(row.created_at)}</time>
    <div className="queue-stage"><Status value={row.status}/></div>
    {score ? <>
      <div className="points"><strong>{score.total}</strong> / 20</div>
      <div className="priority" data-level={score.priority}><Flag size={14}/>{score.priority}</div>
    </> : <><span className="unscored">Not evaluated</span><span className="no-priority">—</span></>}
    <ChevronRight className="queue-arrow" size={16}/>
  </Link>
}
