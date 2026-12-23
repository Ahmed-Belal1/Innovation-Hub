import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, Building2, ChevronLeft, ChevronRight, ClipboardCheck, Factory,
  Gauge, Lightbulb, Network, UserRound, Target, UsersRound, type LucideIcon,
} from 'lucide-react'
import { amount, SubmitLink, useResource } from './shared'
import type { Challenge, Preview, Workspace } from './api'
import { Illustration } from './Illustration'

function Stat({ icon: Icon, value, label }: { icon: LucideIcon; value: number; label: string }) {
  return <div className="stat flex items-center">
    <span className="stat-icon"><Icon size={23} /></span>
    <div><p>{label}</p><strong>{value}</strong></div>
  </div>
}

export function Status({ value }: { value: string }) {
  return <span className="status" data-status={value}>{value}</span>
}

export function SubjectIcon({ category }: { category: string }) {
  const Icon = category === 'Smart metering' ? Gauge : category === 'Digital grid' ? Network
    : category === 'Manufacturing and quality' ? Factory : Lightbulb
  return <span aria-hidden="true" className="subject-icon" data-kind={category}><Icon size={19} /></span>
}

function Recent({ data }: { data: Preview }) {
  return <section className="panel recent">
    <header className="panel-heading">
      <h2>Recent ideas</h2>
      <Link className="text-link" to="/ideas">Explore ideas <ArrowRight size={15} /></Link>
    </header>
    <table>
      <thead><tr><th>Idea</th><th>Department</th><th>Status</th></tr></thead>
      <tbody>{data.recent.map(idea =>
        <tr key={idea.id}>
          <td><div className="flex items-center gap-3">
            <SubjectIcon category={idea.category} />
            <div><Link className="idea-title stretched" to={`/ideas/${idea.id}`}>{idea.title}</Link><p className="author">{idea.author}</p></div>
          </div></td>
          <td>{idea.department}</td>
          <td><Status value={idea.status}/></td>
        </tr>)}</tbody>
    </table>
    {!data.recent.length && <p className="p-5">No ideas in this demo yet.</p>}
  </section>
}

function Spotlight({ challenges }: { challenges: Challenge[] }) {
  const [index, setIndex] = useState(0)
  const challenge = challenges[index]
  if (!challenge) return <section className="panel p-5">No challenges in this demo yet.</section>
  const move = (by: number) => setIndex((index + challenges.length + by) % challenges.length)
  return <section className="panel spotlight" aria-label="Challenge spotlight">
    <header className="panel-heading"><h2>Challenge spotlight</h2>
      <div className="flex gap-1.5">
        <button className="square" aria-label="Previous challenge" onClick={() => move(-1)}><ChevronLeft size={17}/></button>
        <button className="square" aria-label="Next challenge" onClick={() => move(1)}><ChevronRight size={17}/></button>
      </div>
    </header>
    <div className="spotlight-body" aria-live="polite">
      <Illustration id={challenge.id}/>
      <div className="spotlight-content">
        <h3><Link className="stretched" to={`/challenges/${challenge.id}`}>{challenge.title}</Link></h3>
        <p>{challenge.objective}</p>
        <div className="flex items-center gap-3 mt-auto pt-4">
          <Status value={challenge.status}/>
          <span className="flex items-center gap-1.5 text-xs text-muted">
            <Lightbulb size={15}/>{amount(challenge.submissions, 'idea')}
          </span>
        </div>
      </div>
    </div>
  </section>
}

export function Dashboard({ data: workspace }: { data: Workspace }) {
  const preview = useResource<Preview>(workspace.active.key, 'preview')
  const data = preview.data ?? workspace
  return <>
    <div className="page-heading">
      <div><h1>Dashboard</h1><p>Innovation activity across all departments</p></div>
      <div className="page-actions">
        <Link className="secondary" to="/ideas?mine=true"><UserRound size={16}/>My Ideas</Link>
        <SubmitLink/>
      </div>
    </div>
    {preview.error && <p role="alert" className="offline-message">Could not refresh the totals. <button onClick={preview.reload}>Retry</button></p>}
    <section className="panel stats" aria-label="Demo portfolio totals">
      <Stat label="Total ideas" icon={Lightbulb} value={data.ideas}/>
      <Stat label="Contributors" icon={UsersRound} value={data.contributors}/>
      <Stat label="Departments" icon={Building2} value={workspace.departments.length}/>
      <Stat label="Challenges" icon={Target} value={data.challenges.length}/>
    </section>
    <div className="overview"><Recent data={data}/><Spotlight challenges={data.challenges}/></div>
  </>
}

export function Management({ title, data }: { title: string; data: Workspace }) {
  const review = title === 'Proposal review'
  return <>
    <div className="page-heading"><h1>{title}</h1></div>
    <section className="panel placeholder">
      <span className="stat-icon"><ClipboardCheck size={25}/></span>
      <h2>{review ? 'Proposal review' : 'Review workspace'}</h2>
      <p>{review ? 'Inspect a proposal and record a human decision.' : 'Prioritize proposals using human evaluations.'}</p>
      <p className="preview-note">{data.evaluations} evaluations in the demo · Planned for Phase 4</p>
      <Link className="text-link" to="/"><ArrowLeft size={15}/>Back to dashboard</Link>
    </section>
  </>
}
