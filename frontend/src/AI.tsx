import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, LoaderCircle, Sparkles } from 'lucide-react'
import { explain, request, type Key, type Lookup } from './api'
import { date, useResource } from './shared'
import './ai.css'

type Draft = { title: string; problem: string; solution: string; benefits: string }
type Suggestion = { category_id: number | null; reason: string; model: string }
type Inference = { observation: string; check: string; source_field: string | null }
type Analysis = {
  summary: string; author_benefits: string[]; inferred_risks: Inference[]
  possible_dependencies: Inference[]; missing_information: string[]; evaluator_questions: string[]
}
type Insights = { insights: { kind: string; title: string; observation: string; question: string; idea_ids: number[] }[] }
type Saved<T> = { model: string; created_at: string; stale: boolean; result: T
  analyzed: number; eligible: number; evidence: {id: number; title: string}[] }
type View<T> = { result: Saved<T> | null }

function useAI<T>(persona: Key, path: string) {
  const abort = useRef<AbortController>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [output, setOutput] = useState<T>()
  useEffect(() => () => abort.current?.abort(), [])
  async function generate(fields: object) {
    if (abort.current) return
    const current = new AbortController()
    abort.current = current
    setError('')
    setBusy(true)
    try {
      const result = await request<T>(persona, path, 'POST', { ...fields, fictional: true }, current.signal, 20_000)
      if (!current.signal.aborted) setOutput(result)
    } catch (exception) {
      if (!current.signal.aborted) setError(explain(exception))
    } finally {
      if (!current.signal.aborted) {
        abort.current = null
        setBusy(false)
      }
    }
  }
  return { busy, error, output, generate }
}

function AIButton({busy, disabled = false, onClick, children}: {
  busy: boolean; disabled?: boolean; onClick: () => void; children: ReactNode
}) {
  return <button type="button" className="secondary ai-action" disabled={disabled || busy} onClick={onClick}>
    {busy ? <><LoaderCircle size={16} className="animate-spin"/>Generating…</> : <>{children}</>}
  </button>
}

export function CategoryHelp({ persona, draft, categories, selected, apply, saving, children }: {
  persona: Key; draft: Draft; categories: Lookup[]; selected: string; apply: (id: string) => void; saving: boolean
  children: ReactNode
}) {
  const ai = useAI<Suggestion>(persona, 'ai/category')
  const category = categories.find(c => c.id === ai.output?.category_id)
  const applied = !!category && String(category.id) === selected
  const ready = draft.title.trim().length >= 1 && draft.problem.trim().length >= 10
  return <div className="category-ai">
    <div className="row-end">
      <label htmlFor="category_id">Category</label>
      <button type="button" className="text-link" aria-describedby="category-ai-note"
              disabled={!ready || saving || ai.busy} onClick={() => ai.generate(draft)}>
        {ai.busy ? <><LoaderCircle size={14} className="animate-spin"/>Suggesting…</>
          : <><Sparkles size={14}/>{ai.error ? 'Retry suggestion' : 'Suggest Category'}</>}
      </button>
    </div>
    {children}
    <p className="small-label" id="category-ai-note">{ready ? 'Fictional drafts only. Sends text to Groq.' : 'Add a title and describe the problem.'}</p>
    <div aria-live="polite">
      {ai.error && <p className="field-error">{ai.error}</p>}
      {ai.output && <div className="category-answer">
        <strong>{category?.name || 'No category suggested'}</strong>
        <p>{ai.output.reason}</p>
        {category && <button type="button" className="text-link" disabled={applied || saving}
                             onClick={() => apply(String(category.id))}>
          {applied ? 'Category selected' : 'Use suggested category'}
        </button>}
      </div>}
    </div>
  </div>
}

function AIPanel<T>({ persona, path, title, action, refreshAction, disclosure, content, portfolio = false }: {
  persona: Key; path: string; title: string; action: string; refreshAction: string; disclosure: string
  content: (saved: Saved<T>) => ReactNode; portfolio?: boolean
}) {
  const cache = useResource<View<T>>(persona, path)
  const ai = useAI<View<T>>(persona, path)
  const saved = ai.output?.result ?? cache.data?.result
  return <section className="panel ai-panel" aria-label={title} id={portfolio ? 'portfolio-ai' : 'idea-ai'}>
    <div className="row-end ai-heading">
      <h2><Sparkles size={18}/>{title}</h2>
      <AIButton busy={ai.busy} onClick={() => ai.generate({refresh: !!saved})}>
        {ai.error ? 'Retry generation' : saved ? refreshAction : action}
      </AIButton>
    </div>
    <p className="small-label ai-disclosure">{disclosure}</p>
    {ai.error && <p className="field-error" role="alert">{ai.error}</p>}
    {cache.error && !saved && <p className="field-error" role="alert">{cache.error}{' '}
      <button type="button" className="text-link" onClick={cache.reload}>Retry loading saved results</button>
    </p>}
    {saved && <div className="ai-result" aria-live="polite">
      <p className="ai-stamp"><span>{saved.stale ? 'Saved snapshot · source or settings changed' : 'Current snapshot'}</span>
        <span>{date(saved.created_at, true)}</span><span>{saved.model}</span>
        {portfolio && <span>{saved.analyzed} of {saved.eligible} eligible ideas analyzed</span>}
      </p>
      {content(saved)}
    </div>}
  </section>
}

const sourceLabels: Record<string, string> = {
  title: 'Idea title', problem: 'Problem', solution: 'Proposed solution',
  benefits: 'Expected benefits', challenge: 'Challenge objective',
}

function Findings({title, items}: {title: string; items: Inference[]}) {
  if (!items.length) return null
  return <section className="ai-finding">
    <h3>{title}</h3>
    <ul>{items.map((point, index) => <li key={index}>
      {point.observation} <strong>{point.check}</strong>
      {point.source_field && <small>Context · <a className="text-link" href={'#review-' + point.source_field}>
        {sourceLabels[point.source_field]}
      </a></small>}
    </li>)}</ul>
  </section>
}

function Points({title, items, quote = false}: {title: string; items: string[]; quote?: boolean}) {
  if (!items.length) return null
  return <section className="ai-finding"><h3>{title}</h3>
    <ul>{items.map((text, index) => <li key={index}>{quote ? <q>{text}</q> : text}</li>)}</ul>
  </section>
}

export function IdeaAnalysis({ persona, id }: {persona: Key; id: number}) {
  return <AIPanel<Analysis> persona={persona} path={'management/ideas/' + id + '/analysis'}
    title="AI-assisted analysis" action="Generate AI Analysis" refreshAction="Regenerate Analysis"
    disclosure="Sends fictional proposal fields to Groq. Use these suggestions to inform your human review."
    content={({result}) => <>
      <p className="ai-summary">{result.summary}</p>
      <div className="ai-findings">
        <Points title="Author-claimed benefits · source excerpts" items={result.author_benefits} quote/>
        <Findings title="Possible risks to verify" items={result.inferred_risks}/>
        <Findings title="Potential dependencies" items={result.possible_dependencies}/>
        <Points title="Missing information" items={result.missing_information}/>
        <Points title="Questions for the evaluator" items={result.evaluator_questions}/>
      </div>
    </>}/>
}

export function PortfolioAI({persona}: {persona: Key}) {
  return <AIPanel<Insights> persona={persona} path="management/portfolio-insights"
    title="AI Insights" action="Generate Insights" refreshAction="Refresh Insights" portfolio
    disclosure="Sends fictional proposal excerpts to Groq. Explore themes and questions with supporting ideas."
    content={({result, evidence}) => result.insights.length ? <div className="ai-insights">
      {result.insights.map((insight, index) => <article className="ai-finding" key={index}>
        <p className="ai-kind">{insight.kind}</p><h3>{insight.title}</h3>
        <p>{insight.observation}</p><p className="ai-question">{insight.question}</p>
        <ul className="ai-evidence">{insight.idea_ids.map(id => {
          const idea = evidence.find(row => row.id === id)
          return idea && <li key={id}><Link to={'/ideas/' + id} className="text-link">
            {idea.title}<ArrowUpRight size={13}/>
          </Link></li>
        })}</ul>
      </article>)}
    </div> : <p className="ai-summary">The model returned no supported insights for this snapshot.</p>}/>
}
