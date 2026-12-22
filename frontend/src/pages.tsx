import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, Building2, ChevronLeft, ChevronRight, ClipboardCheck, Factory,
  Gauge, Lightbulb, Network, Plus, SquarePen, Target, UsersRound, type LucideIcon,
} from 'lucide-react'
import type { Challenge, Workspace } from './api'
import { Illustration } from './Illustration'

function Stat({ icon: Icon, value, label }: { icon: LucideIcon; value: number; label: string }) {
  return <div className="stat flex items-center">
    <span className="stat-icon"><Icon size={23} /></span>
    <div><p>{label}</p><strong>{value}</strong></div>
  </div>
}

function Status({ value }: { value: string }) {
  return <span className="status" data-status={value}>{value}</span>
}

function SubjectIcon({ category }: { category: string }) {
  const Icon = category === 'Smart metering' ? Gauge : category === 'Digital grid' ? Network
    : category === 'Manufacturing and quality' ? Factory : Lightbulb
  return <span aria-hidden="true" className="subject-icon" data-kind={category}><Icon size={19} /></span>
}

function Recent({ data }: { data: Workspace }) {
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
            <div><p className="idea-title">{idea.title}</p><p className="author">{idea.author}</p></div>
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
        <h3>{challenge.title}</h3>
        <p>{challenge.objective}</p>
        <div className="flex items-center gap-3 mt-auto pt-4">
          <Status value={challenge.status}/>
          <span className="flex items-center gap-1.5 text-xs text-muted">
            <Lightbulb size={15}/>{challenge.submissions} ideas
          </span>
        </div>
      </div>
    </div>
  </section>
}

export function Dashboard({ data }: { data: Workspace }) {
  return <>
    <div className="page-heading">
      <div><h1>Dashboard</h1><p>Innovation activity across all departments</p></div>
      <Link className="primary" to="/submit"><Plus size={18}/>Submit idea</Link>
    </div>
    <section className="panel stats" aria-label="Demo portfolio totals">
      <Stat label="Total ideas" icon={Lightbulb} value={data.ideas}/>
      <Stat label="Contributors" icon={UsersRound} value={data.contributors}/>
      <Stat label="Departments" icon={Building2} value={data.departments.length}/>
      <Stat label="Challenges" icon={Target} value={data.challenges.length}/>
    </section>
    <div className="overview"><Recent data={data}/><Spotlight challenges={data.challenges}/></div>
  </>
}

const previews = {
  ideas: [Lightbulb, 'Idea library', 'Browse proposals by category, department and stage.'],
  idea: [Lightbulb, 'Idea details', 'Read the proposal, follow its progress and join the discussion.'],
  submit: [SquarePen, 'Idea submission', 'Describe the problem, your solution and its expected benefits.'],
  challenges: [Target, 'Challenge directory', 'Explore business objectives and their associated ideas.'],
  challenge: [Target, 'Challenge details', 'Review the business objective and linked submissions.'],
  manage: [ClipboardCheck, 'Review workspace', 'Prioritize proposals using human evaluations.'],
  review: [ClipboardCheck, 'Proposal review', 'Inspect a proposal and record a human decision.'],
} satisfies Record<string, [LucideIcon, string, string]>

export type Module = keyof typeof previews

export function Placeholder({ module, title, data }: { module: Module; title: string; data: Workspace }) {
  const [Icon, label, description] = previews[module]
  const management = module === 'manage' || module === 'review'
  const count = module === 'ideas' ? data.ideas + ' ideas' : module === 'challenges'
    ? data.challenges.length + ' challenges' : management ? data.evaluations + ' evaluations' : ''
  return <>
    <div className="page-heading"><h1>{title}</h1></div>
    <section className="panel placeholder">
      <span className="stat-icon"><Icon size={25}/></span>
      <h2>{label}</h2>
      <p>{description}</p>
      <p className="preview-note">{count && count + ' in the demo · '}Planned for Phase {management ? '4' : '3'}</p>
      <Link className="text-link" to="/"><ArrowLeft size={15}/>Back to dashboard</Link>
    </section>
  </>
}
