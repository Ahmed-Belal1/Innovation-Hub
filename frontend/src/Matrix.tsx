import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, ChevronRight, X } from 'lucide-react'
import type { Key } from './api'
import { amount, Pending, useResource } from './shared'
import { queueUrl, type QueueRow } from './managementTypes'

const zones = ['Strategic bets', 'Quick wins', 'Lower priority', 'Incremental improvements']
const zone = (impact:number, feasibility:number) => (impact >= 4 ? 0 : 2) + (feasibility >= 4 ? 1 : 0)
const scale = [1,2,3,4,5]

export function Matrix({ persona }: {persona:Key}) {
  const resource = useResource<QueueRow[]>(persona,'management/ideas?sort=priority')
  const [params,setParams] = useSearchParams()
  if (!resource.data) return <Pending {...resource}/>
  const evaluated = resource.data.filter(r=>r.evaluation)
  const groups = new Map<string,QueueRow[]>()
  for (const idea of evaluated) {
    const {impact,feasibility} = idea.evaluation!
    const key = impact+'-'+feasibility
    if (!groups.has(key)) groups.set(key,[])
    groups.get(key)!.push(idea)
  }
  const selected = params.get('cell') || ''
  const subset = groups.get(selected)
  const clear = () => setParams({tab:'matrix'},{replace:true})
  const from = '/manage?' + params
  return <>
    <div className="matrix-layout">
      <section className="panel matrix-panel">
        <h2>Impact vs. technical feasibility</h2>
        <p className="small-label">Select a point to see all ideas with those scores.</p>
        <div className="plot">
          <strong className="y-label">Business impact</strong>
          <div className="y-ticks">{[...scale].reverse().map(n=><span key={n}>{n}</span>)}</div>
          <div className="score-grid">
            {[...scale].reverse().flatMap(i=>scale.map(f=>{
              const key = i+'-'+f
              const items = groups.get(key)
              const label = 'Impact '+i+', feasibility '+f
              return <div key={key} data-zone={zone(i,f)} className="matrix-cell">
                {items && <button type="button" aria-label={label+', '+amount(items.length,'idea')}
                  aria-pressed={selected===key}
                  title={label+'\n'+items.map(r=>r.title).join('\n')}
                  onClick={()=>selected===key ? clear() : setParams({tab:'matrix',cell:key},{replace:true})}>
                  {items.length}
                </button>}
              </div>
            }))}
          </div>
          <div className="x-ticks">{scale.map(n=><span key={n}>{n}</span>)}</div>
          <strong className="x-label">Technical feasibility</strong>
        </div>
        <div className="matrix-key">
          {zones.map((name,index)=><span data-zone={index} key={name}><i/>{name}</span>)}
        </div>
        <p className="small-label matrix-caption">Numbers show idea counts. Scores of 4 or 5 are high on each axis.</p>
      </section>
      <section className="panel ranked">
        <div className="row-end">
          <h2>{subset ? 'Selected ideas' : 'Evaluated ideas'} ({(subset ?? evaluated).length})</h2>
          {subset && <button className="text-link" onClick={clear}><X size={14}/>Show all</button>}
        </div>
        <p className="small-label">{subset ? 'Impact '+selected[0]+' · Feasibility '+selected[2] : 'By human priority, then total score'}</p>
        <div className="ranking-list" key={selected}>
          {(subset ?? evaluated).map(row=>{
            const scores=row.evaluation!
            return <Link key={row.id} to={'/manage/'+row.id} state={{from}}>
              <div><strong>{row.title}</strong>
                <small><span className="priority" data-level={scores.priority}>{scores.priority}</span>
                  {' · Impact '+scores.impact+' · Feasibility '+scores.feasibility}</small></div>
              <span className="points"><b>{scores.total}</b>/20</span><ChevronRight size={15}/>
            </Link>
          })}
          {!evaluated.length && <p className="empty-review">No evaluations yet.</p>}
        </div>
        <Link className="text-link" to={queueUrl({priority:'unscored'})}>
          {resource.data.length-evaluated.length} without evaluation <ArrowRight size={15}/>
        </Link>
      </section>
    </div>
  </>
}
