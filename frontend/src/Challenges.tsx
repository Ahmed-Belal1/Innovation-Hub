import { ArrowRight, Lightbulb, Target } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import type { Brief, Key, Results } from './api'
import { IdeaCards, Pager } from './Explore'
import { Illustration } from './Illustration'
import { Status } from './pages'
import { amount, Pending, ReturnLink, SubmitLink, useResource } from './shared'

export function Challenges({ persona }: { persona: Key }) {
  const resource = useResource<Brief[]>(persona, 'challenges')
  return <>
    <div className="page-heading">
      <div><h1>Challenges</h1><p>Find a business problem to work on with colleagues.</p></div>
    </div>
    {!resource.data ? <Pending {...resource}/> :
      <div className="challenge-grid">{resource.data.map(brief =>
        <article key={brief.id} className="panel challenge-card">
          <Illustration id={brief.id}/>
          <div className="row-end">
            <span className="small-label">{brief.category}</span><Status value={brief.status}/>
          </div>
          <h2><Link className="stretched" to={'/challenges/' + brief.id}>{brief.title}</Link></h2>
          <p>{brief.description}</p>
          <h3>Business objective</h3>
          <p>{brief.objective}</p>
          <div className="row-end">
            <span className="count"><Lightbulb size={16}/>{amount(brief.submissions, 'idea')}</span>
            <span className="text-link">View challenge <ArrowRight size={15}/></span>
          </div>
        </article>)}</div>}
  </>
}

export function ChallengeDetail({ persona, id }: { persona: Key; id: string }) {
  const [params, set] = useSearchParams()
  const page = Number(params.get('page')) || 1
  const resource = useResource<Brief>(persona, 'challenges/' + id)
  const ideas = useResource<Results>(persona, `ideas?challenge_id=${id}&limit=8&page=${page}`)
  const brief = resource.data
  return <>
    <ReturnLink to="/challenges">Challenges</ReturnLink>
    {!brief ? <Pending {...resource}/> : <>
      <section className="panel challenge-hero">
        <div className="min-w-0">
          <div className="flex items-center flex-wrap gap-3"><Status value={brief.status}/>
            <span className="small-label">{brief.category}</span></div>
          <h1>{brief.title}</h1><p>{brief.description}</p>
          <div className="objective"><Target size={19}/><div><strong>Business objective</strong><p>{brief.objective}</p></div></div>
        </div>
        <Illustration id={brief.id}/>
      </section>
      <div className="row-end linked-heading">
        <h2>Associated ideas <span>({brief.submissions})</span></h2>
        {brief.status === 'Open' ? <SubmitLink challenge={brief.id}/> : <span className="small-label">Submissions closed</span>}
      </div>
      {!ideas.data ? <Pending {...ideas}/> : <>
        {ideas.data.items.length ? <IdeaCards items={ideas.data.items} from={`/challenges/${id}?page=${page}`}/>
          : <p className="panel p-5">No associated ideas on this page.</p>}
        <div className="flex justify-end mt-5">
          <Pager result={ideas.data} change={p => { set({ page: String(p) }); window.scrollTo(0,0) }}/>
        </div>
      </>}
    </>}
  </>
}
