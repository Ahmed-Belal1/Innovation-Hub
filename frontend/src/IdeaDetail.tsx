import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useLocation, Link } from 'react-router-dom'
import { ArrowUpRight, Building2, CalendarDays, Check, Clock3, LockKeyhole, MessageSquare, Target, ThumbsUp } from 'lucide-react'
import { explain, request, type Detail, type Key } from './api'
import { Status, SubjectIcon } from './pages'
import { Related } from './Suggestions'
import { amount, date, initials, Pending, ReturnLink, useDraft, useResource } from './shared'

type Props = { persona: Key; id: string }

export function IdeaDetail({ persona, id }: Props) {
  const resource = useResource<Detail>(persona, 'ideas/' + id)
  const location = useLocation()
  const prior = location.state?.from
  const fromChallenge = typeof prior === 'string' && prior.startsWith('/challenges/')
  const back = fromChallenge || (typeof prior === 'string' && prior.startsWith('/ideas?')) ? prior : '/ideas'
  return <>
    <ReturnLink to={back}>{fromChallenge ? 'Back to challenge' : 'Explore Ideas'}</ReturnLink>
    {resource.data ? <Proposal initial={resource.data} persona={persona}/> : <Pending {...resource}/>}
  </>
}

function Proposal({ initial, persona }: { initial: Detail; persona: Key }) {
  const [idea, setIdea] = useState(initial)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState<'vote'|'comment'|null>(null)
  const [feedback, setFeedback] = useState<{ where: string; text: string }>()
  const posted = useRef<number | null>(null)
  const path = 'ideas/' + idea.id
  useDraft(!!comment.trim(), busy !== null)
  useEffect(() => {
    if (posted.current !== null) {
      document.getElementById('comment-' + posted.current)?.scrollIntoView({ block: 'nearest' })
      posted.current = null
    }
  }, [idea.comments])

  async function toggle() {
    if (busy) return
    setBusy('vote')
    setFeedback(undefined)
    try {
      const result = await request<Pick<Detail,'has_voted'|'votes'>>(persona, path + '/vote', idea.has_voted ? 'DELETE' : 'PUT')
      setIdea(prev => ({ ...prev, ...result }))
    } catch (e) {
      setFeedback({where:'vote',text:explain(e)})
    } finally { setBusy(null) }
  }

  async function add(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const body = comment.trim()
    if (!body || Array.from(body).length > 1000) {
      setFeedback({where:'comment',text:'Enter a comment of 1 to 1,000 characters.'})
      return
    }
    setBusy('comment')
    setFeedback(undefined)
    try {
      const result = await request<Detail['comments'][number]>(persona, path + '/comments', 'POST', {body})
      posted.current = result.id
      setIdea(prev => ({ ...prev, comments: [...prev.comments, result], comment_count: prev.comment_count + 1 }))
      setComment('')
    } catch (e) {
      setFeedback({where:'comment',text:explain(e)})
    } finally { setBusy(null) }
  }

  return <div className="split-view proposal">
    <div className="min-w-0">
      <article className="panel proposal-body">
        <div className="row-end"><div className="category"><SubjectIcon category={idea.category}/>{idea.category}</div>
          <Status value={idea.status}/></div>
        <h1>{idea.title}</h1>
        <div className="metadata">
          <span><span className="mini-avatar">{initials(idea.author)}</span>{idea.author}</span>
          <span><Building2 size={15}/>{idea.department}</span>
          <span><CalendarDays size={15}/>{date(idea.created_at)}</span>
        </div>
        <section><h2>Problem or opportunity</h2><p>{idea.problem}</p></section>
        <section><h2>Proposed solution</h2><p>{idea.solution}</p></section>
        <section><h2>Expected benefits</h2><p>{idea.benefits}</p></section>
      </article>
      <section className="panel discussion" id="discussion">
        <h2><MessageSquare size={18}/>Comments ({idea.comment_count})</h2>
        {!idea.read_only && <form onSubmit={add}>
          <textarea placeholder="Share a question or suggestion" aria-label="Comment" rows={2}
                    disabled={busy==='comment'} value={comment} onChange={e => { setComment(e.target.value); setFeedback(undefined) }}/>
          {feedback?.where==='comment' && <p className="field-error" role="alert">{feedback.text}</p>}
          <div className="row-end"><span className="limit">{Array.from(comment).length}/1000</span>
            <button className="primary" disabled={!!busy}>{busy==='comment' ? 'Posting…' : 'Post comment'}</button></div>
        </form>}
        {!idea.comments.length && <p className="small-label">No comments yet.</p>}
        {[...idea.comments].reverse().map(note =>
          <article className="comment" key={note.id} id={'comment-' + note.id}>
            <span className="mini-avatar">{initials(note.author)}</span>
            <div><div className="comment-author"><strong>{note.author}</strong><time dateTime={note.created_at}>{date(note.created_at,true)}</time></div>
              <p>{note.body}</p></div>
          </article>)}
      </section>
    </div>
    <aside className="idea-aside">
      <section className="panel engagement">
        <div className="row-end">
          <span><ThumbsUp size={17}/>{amount(idea.votes,'vote')}</span>
          <a href="#discussion"><MessageSquare size={17}/>{amount(idea.comment_count,'comment')}</a>
        </div>
        {idea.read_only ? <p className="read-only"><LockKeyhole size={15}/>This idea is read-only.</p>
        : idea.is_author ? <p className="read-only">You cannot upvote your own idea.</p>
        : <button className={'vote-action ' + (idea.has_voted ? 'secondary' : 'primary')}
                  onClick={toggle} aria-pressed={idea.has_voted} disabled={!!busy}>
            {idea.has_voted ? <><Check size={17}/>Remove upvote</> : <><ThumbsUp size={17}/>Upvote idea</>}
          </button>}
        {feedback?.where==='vote' && <p className="field-error" role="alert">{feedback.text}</p>}
      </section>
      {idea.challenge && <section className="panel challenge-link">
        <h2><Target size={18}/>Challenge</h2>
        <Link to={'/challenges/' + idea.challenge.id}>{idea.challenge.title}<ArrowUpRight size={17}/></Link>
      </section>}
      <Related persona={persona} path={path}/>
      <section className="panel history">
        <h2><Clock3 size={18}/>Status history</h2>
        <ol>{[...idea.history].reverse().map(step =>
          <li key={step.status}><strong>{step.status}</strong>
            <span>{date(step.created_at)} · {step.actor}</span>
          </li>)}</ol>
      </section>
    </aside>
  </div>
}
