import { Link } from 'react-router-dom'
import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis } from 'recharts'
import { ArrowRight, CheckCircle2, ChevronRight, ClipboardCheck, FlaskConical, Lightbulb, UsersRound, ListChecks } from 'lucide-react'
import type { Key } from './api'
import { date, Pending, useResource } from './shared'
import { queueUrl, type Distribution, type Portfolio } from './managementTypes'

const stageColors: Record<string,string> = {
  'Submitted':'#6286c7', 'Under Review':'#df9c36', Shortlisted:'#9470c7', Pilot:'#319779', Implemented:'#286889',
}

function Breakdown({ title, field, items, color }: {
  title:string; field:string; items:Distribution; color:string
}) {
  return <section className="panel breakdown">
    <h2>{title}</h2>
    <div className="breakdown-content">
      <div className="bar-plot" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%" minWidth={1}>
          <BarChart data={items} layout="vertical" margin={{top:0,left:0,right:0,bottom:0}} accessibilityLayer={false}>
            <XAxis hide type="number" domain={[0,(max:number)=>Math.max(1,max)]}/>
            <YAxis hide type="category" dataKey="name"/>
            <Bar dataKey="count" barSize={9} isAnimationActive={false} fill={color}
                 radius={3} background={{fill:'#f2f1ef',radius:3}}/>
          </BarChart>
        </ResponsiveContainer>
      </div>
      {items.map(item=><Link key={item.id} to={queueUrl({[field]:String(item.id)})}>
        <span>{item.name}</span><strong>{item.count}</strong>
      </Link>)}
    </div>
  </section>
}

export function Analytics({ persona }: {persona:Key}) {
  const resource = useResource<Portfolio>(persona,'management/analytics')
  const data = resource.data
  if (!data) return <Pending {...resource}/>
  const stages = data.stages
  const metrics = [
    {label:'Total ideas',count:data.total,icon:Lightbulb,filter:queueUrl()},
    {label:'Contributors',count:data.contributors,icon:UsersRound,filter:queueUrl({sort:'author'})},
    {label:'Under review',count:stages['Under Review'],icon:ClipboardCheck,filter:queueUrl({status:'Under Review'})},
    {label:'Shortlisted',count:stages.Shortlisted,icon:ListChecks,filter:queueUrl({status:'Shortlisted'})},
    {label:'Active pilots',count:stages.Pilot,icon:FlaskConical,filter:queueUrl({status:'Pilot'})},
    {label:'Implemented',count:stages.Implemented,icon:CheckCircle2,filter:queueUrl({status:'Implemented'})},
  ]
  return <div className="analytics">
    <section className="panel portfolio-metrics" aria-label="Portfolio totals">
      {metrics.map(({label,count,icon:Icon,filter})=><Link key={label} to={filter}>
        <span><Icon size={16}/>{label}</span><strong>{count}</strong>
      </Link>)}
    </section>
    <section className="panel pipeline">
      <div className="row-end"><h2>Innovation pipeline</h2>
        <Link className="text-link" to={queueUrl()}>View queue <ArrowRight size={15}/></Link></div>
      <div className="pipe-details">
        <div>
          <div className="pipe-bar" aria-hidden="true">
            {Object.entries(stageColors).map(([stage,color])=>stages[stage]>0 &&
              <span key={stage} style={{flex:stages[stage],background:color}}/>)}
          </div>
          <div className="pipe-counts">
            {Object.entries(stageColors).map(([stage,color])=>
              <Link key={stage} to={queueUrl({status:stage})}>
                <i style={{background:color}}/>{stage} <strong>{stages[stage]}</strong>
              </Link>)}
          </div>
        </div>
        <Link className="archive-count" to={queueUrl({status:'Archived'})}>
          <span>Archived</span><strong>{stages.Archived}</strong>
        </Link>
      </div>
    </section>
    <div className="breakdowns">
      <Breakdown title="Ideas by category" items={data.categories} field="category_id" color="#b72943"/>
      <Breakdown title="Ideas by department" items={data.departments} field="department_id" color="#627b98"/>
    </div>
    {/* A future portfolio analysis panel can follow the measured distributions. */}
    <section className="panel activity">
      <div className="row-end"><h2>Recent activity</h2>
        <Link className="text-link" to="/manage?tab=matrix">{data.evaluated} evaluations <ArrowRight size={15}/></Link></div>
      {data.activity.map((event,index)=><Link key={index} to={'/manage/'+event.idea_id} state={{from:'/manage'}}>
        <span className="event-label">{event.event}</span>
        <strong>{event.title}</strong><span>{event.actor}</span><time>{date(event.created_at,true)}</time><ChevronRight size={15}/>
      </Link>)}
      {!data.activity.length && <p className="small-label">No recent activity.</p>}
    </section>
  </div>
}
