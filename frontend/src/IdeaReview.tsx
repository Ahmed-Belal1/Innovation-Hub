import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Archive, ArrowRight, ArrowUpRight, Check, Clock3, ClipboardCheck, LockKeyhole,
         MessageSquare, ThumbsUp, Workflow } from 'lucide-react'
import { explain, request, RequestError, type Key } from './api'
import { Status, SubjectIcon } from './pages'
import { amount, Choice, date, initials, Pending, ReturnLink, useDraft, useResource } from './shared'
import { IdeaAnalysis } from './AI'
import { priorities, queueUrl, type Criteria, type Review } from './managementTypes'

const rubric = [
  ['impact','Business impact','From little identified value to a major benefit across teams or customers.'],
  ['feasibility','Technical feasibility','From a blocker to a test using existing capabilities.'],
  ['alignment','Strategic alignment','From a weak business link to a priority challenge.'],
  ['ease','Ease of implementation','From many operational changes to a small, reversible change.'],
] as const
const actions: Record<string,string> = {
  'Under Review':'Start Review', Shortlisted:'Shortlist', Pilot:'Launch Pilot', Implemented:'Mark Implemented', Archived:'Archive',
}

export function IdeaReview({id,persona}:{id:string;persona:Key}) {
  const location=useLocation()
  const from=location.state?.from
  const back = typeof from==='string' && (from==='/manage' || from.startsWith('/manage?')) ? from : queueUrl()
  const resource=useResource<Review>(persona,'management/ideas/'+id)
  return <div className="management">
    <div className="review-back">
      <ReturnLink to={back}>{back.includes('matrix') ? 'Prioritization' : back==='/manage' ? 'Overview' : 'Review queue'}</ReturnLink>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {resource.data && <a href="#idea-ai" className="text-link">AI-assisted analysis</a>}
        <Link to={'/ideas/'+id} className="text-link">Public view <ArrowUpRight size={16}/></Link>
      </div>
    </div>
    {resource.data ? <ReviewDesk initial={resource.data} persona={persona}/> : <Pending {...resource}/>}
  </div>
}

function Proposal({ review, persona }: {review:Review;persona:Key}) {
  const {idea}=review
  return <div className="review-left">
    <article className="panel proposal-body">
      <div className="row-end"><div className="category"><SubjectIcon category={idea.category}/>{idea.category}</div>
        <Status value={idea.status}/></div>
      <h1 id="review-title">{idea.title}</h1>
      <div className="metadata">
        <span><span className="mini-avatar">{initials(idea.author)}</span>{idea.author}</span>
        <span>{idea.department}</span><time>{date(idea.created_at)}</time>
      </div>
      {idea.challenge && <Link id="review-challenge" className="text-link review-challenge" to={'/challenges/'+idea.challenge.id}>
        {idea.challenge.title}<ArrowUpRight size={15}/></Link>}
      <section id="review-problem"><h2>Problem or opportunity</h2><p>{idea.problem}</p></section>
      <section id="review-solution"><h2>Proposed solution</h2><p>{idea.solution}</p></section>
      <section id="review-benefits"><h2>Expected benefits</h2><p>{idea.benefits}</p></section>
    </article>
    <IdeaAnalysis persona={persona} id={idea.id}/>
    <section className="panel community">
      <div className="row-end"><h2><MessageSquare size={17}/>Comments ({idea.comment_count})</h2>
        <span className="count"><ThumbsUp size={16}/>{amount(idea.votes,'vote')}</span></div>
      {!idea.comments.length && <p className="small-label mt-3">No comments yet.</p>}
      {[...idea.comments].reverse().map(note=><article className="comment" key={note.id}>
        <span className="mini-avatar">{initials(note.author)}</span>
        <div><div className="comment-author"><strong>{note.author}</strong><time>{date(note.created_at,true)}</time></div>
          <p>{note.body}</p></div>
      </article>)}
    </section>
    <section className="panel history">
      <h2><Clock3 size={17}/>Public status history</h2>
      <ol>{[...idea.history].reverse().map(step=><li key={step.status}><strong>{step.status}</strong>
        <span>{step.actor} · {date(step.created_at,true)}</span></li>)}</ol>
    </section>
  </div>
}

function ReviewDesk({initial,persona}:{initial:Review;persona:Key}) {
  const [review,setReview]=useState(initial)
  const [editing,setEditing]=useState(!initial.evaluation)
  const [dirty,setDirty]=useState(false)
  const [target,setTarget]=useState('')
  const [busy,setBusy]=useState(false)
  const [feedback,setFeedback]=useState('')
  const [error,setError]=useState('')
  const [stale,setStale]=useState(false)
  const workflow=useRef<HTMLElement>(null)
  useEffect(()=>{
    if (feedback || error) workflow.current?.scrollIntoView({block:'nearest'})
  },[feedback,error])
  const {idea,evaluation,next_stages}=review
  const forward=next_stages.find(s=>s!=='Archived')
  const canScore=!idea.is_author && idea.status==='Under Review'
  const editingScore=canScore && editing
  const path='management/ideas/'+idea.id
  useDraft(dirty,busy)

  function change() {
    setDirty(true)
    setFeedback('')
    if (!stale) setError('')
  }

  function discard() {
    if (dirty && !window.confirm('Discard your unsaved changes?')) return false
    setDirty(false)
    setTarget('')
    setEditing(!evaluation)
    setError('')
    setFeedback('')
    return true
  }

  function choose(stage:string) {
    if (!discard()) return
    if (stage==='Under Review') void save({target:stage})
    else setTarget(stage)
  }

  async function save(payload:Record<string,unknown>) {
    if (busy || stale) return
    setBusy(true)
    setError('')
    setFeedback('')
    const transition=!!payload.target
    try {
      const result=await request<Review>(persona, path+(transition?'/transitions':'/evaluation'),
        transition?'POST':'PUT',{ ...payload, expected_version:review.version })
      setReview(result)
      setTarget('')
      setEditing(!result.evaluation)
      setDirty(false)
      setFeedback(transition ? 'Moved to '+result.idea.status+'.' : 'Evaluation saved. Stage unchanged.')
    } catch (err) {
      setError(explain(err))
      setStale(err instanceof RequestError && err.status===409)
    } finally { setBusy(false) }
  }

  async function reload() {
    if (dirty && !window.confirm('Discard your draft and load the latest review?')) return
    setBusy(true)
    try {
      const latest=await request<Review>(persona,path)
      setReview(latest)
      setEditing(!latest.evaluation)
      setDirty(false)
      setError('')
      setTarget('')
      setStale(false)
    } catch (err) { setError(explain(err)) }
    finally { setBusy(false) }
  }

  return <div className="review-desk">
    <Proposal review={review} persona={persona}/>
    <div className="review-tools">
      <section className="panel workflow" ref={workflow}>
        <div className="row-end"><h2><Workflow size={18}/>Workflow</h2>
          <span className="private"><LockKeyhole size={13}/>Manager only</span></div>
        {feedback && !editingScore && <p role="status" className="saved"><Check size={15}/>{feedback}</p>}
        {idea.is_author ? <p className="small-label">Another manager must review and decide on your idea.</p> :
          idea.read_only ? <p className="small-label">This {idea.status.toLowerCase()} idea is read-only.</p> :
          target ? <DecisionForm target={target} review={review} cancel={discard} save={save}
                    change={change} disabled={busy||stale}/> :
          <div className="workflow-actions">
            {forward ? <button className="primary" disabled={busy||stale||(editingScore && !!evaluation)}
              onClick={()=>choose(forward)}>{actions[forward]}<ArrowRight size={16}/></button>
              : <p className="small-label">Save a scorecard to shortlist.</p>}
            <button className="secondary" disabled={busy||stale} onClick={()=>choose('Archived')}>
              <Archive size={15}/>Archive</button>
          </div>}
        {review.pilot_owner && <div className="pilot-info">
          <strong>Pilot owner · {review.pilot_owner}</strong><p>{review.pilot_test}</p>
          <p>Review date · {date(review.review_on+'T00:00:00')}</p></div>}
        {error && <div role="alert" className="notice">{error}
          {stale && <button className="text-link ml-2" onClick={reload} disabled={busy}>Reload review</button>}</div>}
      </section>
      {!idea.is_author && !target && editingScore ?
        <Scorecard key={review.version} review={review} change={change} cancel={discard}
          disabled={busy||stale} save={save}/> :
        <section className="panel saved-score">
          <div className="row-end"><h2><ClipboardCheck size={18}/>Human evaluation</h2>
            {evaluation && <strong className="total">{evaluation.total}/20</strong>}</div>
          {!evaluation ? <p className="small-label mt-3">
            {idea.status==='Submitted' && !idea.is_author ? 'Start review to score this idea.' : 'Not evaluated.'}</p> : <>
            {rubric.map(([key,label])=><div key={key} className="score-line"><span>{label}</span><strong>{evaluation[key]}/5</strong></div>)}
            <div className="score-line"><span>Priority</span><strong className="priority" data-level={evaluation.priority}>{evaluation.priority}</strong></div>
            <p className="rationale">{evaluation.rationale}</p>
            <p className="small-label">{evaluation.reviewer} · {date(evaluation.updated_at,true)}</p>
            {canScore && !target && <button className="text-link mt-3" disabled={busy||stale}
              onClick={()=>{setEditing(true);setFeedback('')}}>Edit evaluation</button>}
          </>}
        </section>}
      {review.decisions.some(d=>d.private_note && d.status!=='Pilot') && <section className="panel private-history">
        <h2><LockKeyhole size={16}/>Private decision notes</h2>
        {review.decisions.filter(d=>d.private_note && d.status!=='Pilot').map(d=><div key={d.status}>
          <strong>{d.status}</strong><p>{d.private_note}</p>
          <span className="small-label">{d.actor} · {date(d.created_at,true)}</span>
        </div>)}
      </section>}
    </div>
  </div>
}

type EditorProps = {
  review:Review; cancel:()=>boolean; change:()=>void
  disabled:boolean; save:(payload:Record<string,unknown>)=>Promise<void>
}

function Scorecard({review,cancel,change,disabled,save}:EditorProps) {
  const prior=review.evaluation
  const [scores,setScores]=useState<Partial<Criteria>>(()=>
    prior ? {impact:prior.impact,feasibility:prior.feasibility,alignment:prior.alignment,ease:prior.ease} : {})
  const [priority,setPriority]=useState<string>(prior?.priority ?? '')
  const [reason,setReason]=useState(prior?.rationale ?? '')
  const complete=rubric.every(([key])=>!!scores[key])
  const total=Object.values(scores).reduce((sum,n)=>sum+n,0)
  function submit(e:FormEvent) {
    e.preventDefault()
    if (complete && priority && reason.trim()) void save({...scores,priority,rationale:reason.trim()})
  }
  return <form className="panel scorecard" onChange={change} onSubmit={submit}>
    <fieldset disabled={disabled}>
      <div className="row-end"><h2><ClipboardCheck size={18}/>Human evaluation</h2>
        {complete ? <strong className="total" aria-live="polite">{total}/20</strong> : <span className="small-label">1 low · 5 high</span>}</div>
      {rubric.map(([key,label,description])=><div className="criterion" key={key}>
        <div><strong id={'criterion-'+key}>{label}</strong><p>{description}</p></div>
        <div className="rating" role="radiogroup" aria-labelledby={'criterion-'+key}>
          {[1,2,3,4,5].map(n=><label key={n}>
            <input type="radio" name={key} value={n} checked={scores[key]===n} required
              onChange={()=>setScores({...scores,[key]:n})}/><span>{n}</span>
          </label>)}
        </div>
      </div>)}
      <div className="priority-row"><label htmlFor="priority">Priority</label>
        <Choice label="Priority" id="priority" value={priority} change={setPriority}
          prompt="Select priority" options={priorities.map(name=>({id:name,name}))}/></div>
      <label htmlFor="rationale">Evaluation rationale</label>
      <textarea id="rationale" required rows={2} maxLength={1500} value={reason}
        placeholder="What evidence supports your scores?" onChange={e=>setReason(e.target.value)}/>
      <div className="form-actions">
        {prior && <button type="button" className="secondary" onClick={cancel}>Cancel</button>}
        <button className="primary" disabled={!complete||!priority||!reason.trim()}>Save evaluation</button>
      </div>
    </fieldset>
  </form>
}

function DecisionForm({target,review,change,disabled,cancel,save}:EditorProps & {target:string}) {
  const [owner,setOwner]=useState('')
  const [text,setText]=useState('')
  const [day,setDay]=useState('')
  const pilot=target==='Pilot'
  const complete=target==='Implemented'
  const label=pilot?'Test objective':complete?'Implementation outcome':target==='Archived'?'Archive reason':'Shortlist reason'
  function submit(e:FormEvent) {
    e.preventDefault()
    const fields=pilot ? {pilot_owner_id:Number(owner),pilot_test:text.trim(),review_on:day} :
      complete ? {outcome:text.trim()} : {reason:text.trim()}
    void save({target,...fields})
  }
  return <form className="decision" onSubmit={submit} onChange={change}>
    <fieldset disabled={disabled}>
      {pilot && <>
        <label htmlFor="owner">Pilot owner</label>
        <Choice id="owner" label="Pilot owner" value={owner} change={setOwner} options={review.owners} prompt="Select owner"/>
        <label htmlFor="review-date">Review date</label>
        <input id="review-date" type="date" value={day} onChange={e=>setDay(e.target.value)} required/>
      </>}
      <label htmlFor="decision-note">{label}</label>
      <textarea id="decision-note" rows={3} maxLength={1500} value={text} onChange={e=>setText(e.target.value)} required/>
      {target==='Archived' && <p className="small-label">Archiving ends the workflow and makes the idea read-only.</p>}
      <div className="form-actions">
        <button className="secondary" type="button" onClick={cancel}>Cancel</button>
        <button className="primary" disabled={!text.trim() || (pilot && (!owner || !day))}>
          Confirm {pilot?'pilot':complete?'implementation':actions[target].toLowerCase()}
        </button>
      </div>
    </fieldset>
  </form>
}
