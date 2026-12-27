import { useRef, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Layers, SquarePen } from 'lucide-react'
import { explain, request, RequestError, type Brief, type Detail, type Workspace } from './api'
import { Choice, Pending, useDraft, useResource } from './shared'
import { Similar } from './Suggestions'
import { CategoryHelp } from './AI'

const fields = [
  ['title', 'Idea title', 5, 120, 'Give your idea a short, descriptive title'],
  ['problem', 'Problem or opportunity', 10, 1000, 'What is happening today, and who is affected?'],
  ['solution', 'Proposed solution', 10, 1500, 'Describe the change and how it would work.'],
  ['benefits', 'Expected benefits', 10, 800, 'What would improve for customers, teams or the business?'],
] as const

export function Submit({ data }: { data: Workspace }) {
  const options = useResource<Brief[]>(data.active.key, 'challenges')
  return options.data ? <Editor data={data} challenges={options.data}/> : <Pending {...options}/>
}

function Editor({ data, challenges }: { data: Workspace; challenges: Brief[] }) {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const open = challenges.filter(c => c.status === 'Open')
  const selected = params.get('challenge_id') || ''
  const linked = open.find(c => String(c.id) === selected)
  const defaults = {
    title: '', problem: '', solution: '', benefits: '',
    department_id: String(data.departments.find(d => d.name === data.active.department)?.id ?? ''),
    category_id: String(linked?.category_id ?? ''), challenge_id: selected,
  }
  type Name = keyof typeof defaults
  const [values, setValues] = useState(defaults)
  const { title, problem, solution, benefits } = values
  const draft = { title, problem, solution, benefits }
  const categoryChosen = useRef(false)
  const [token] = useState(() => crypto.randomUUID())
  const [errors, setErrors] = useState<Record<string,string>>({})
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const activeRequest = useRef(false)
  const dirty = (Object.keys(defaults) as Name[]).some(name => values[name] !== defaults[name])
  const saved = useDraft(dirty, saving)
  const current = open.find(c => String(c.id) === values.challenge_id)
  const invalidLink = values.challenge_id && !current
  const cancelTo = linked ? '/challenges/' + linked.id : '/ideas'

  function change(name: Name, next: string) {
    const changes: Partial<typeof values> = { [name]: next }
    if (name === 'category_id') categoryChosen.current = !!next
    if (name === 'challenge_id' && !categoryChosen.current) {
      changes.category_id = String(open.find(c => String(c.id) === next)?.category_id ?? '')
    }
    setValues(v => ({ ...v, ...changes }))
    setErrors(prev => ({ ...prev, [name]: '', ...(changes.category_id ? { category_id: '' } : {}) }))
    setMessage('')
  }

  function showErrors(next: Record<string,string>, message: string) {
    setErrors(next)
    setMessage(message)
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.submission [aria-invalid=true]')?.focus())
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (activeRequest.current) return
    const invalid: Record<string, string> = {}
    const text = { title: '', problem: '', solution: '', benefits: '' }
    for (const [name, , min, max] of fields) {
      text[name] = values[name].trim()
      const size = Array.from(text[name]).length
      if (size < min || size > max) invalid[name] = `Enter between ${min} and ${max} characters.`
    }
    if (!values.department_id) invalid.department_id = 'Select a department.'
    if (!values.category_id) invalid.category_id = 'Select a category.'
    if (invalidLink) invalid.challenge_id = 'Select an open challenge or remove the link.'
    if (Object.keys(invalid).length) return showErrors(invalid, 'Please check the highlighted fields.')
    activeRequest.current = true
    setSaving(true)
    setMessage('')
    setErrors({})
    try {
      const idea = await request<Detail>(data.active.key, 'ideas', 'POST', {
        ...text, department_id: Number(values.department_id), category_id: Number(values.category_id),
        challenge_id: values.challenge_id ? Number(values.challenge_id) : null, submission_token: token,
      })
      saved()
      navigate('/ideas/' + idea.id, { replace: true })
    } catch (err) {
      activeRequest.current = false
      setSaving(false)
      showErrors(err instanceof RequestError ? err.fields : {}, explain(err))
    }
  }

  function hint(name: Name) {
    return errors[name] && <span id={name + '-error'} className="field-error">{errors[name]}</span>
  }
  return <>
    <div className="page-heading"><h1>Submit Idea</h1></div>
    <form className="submission split-view" onSubmit={save} noValidate>
      <fieldset className="panel proposal-fields" disabled={saving}>
        <h2><SquarePen size={18}/>Idea details</h2>
        {fields.map(([name, label, , max, placeholder]) => {
          const props = { id: name, name, placeholder, required: true, value: values[name],
            'aria-invalid': !!errors[name], 'aria-describedby': errors[name] ? name + '-error' : undefined,
            onChange: (e: {target:{value:string}}) => change(name, e.target.value) }
          return <div className="field" key={name}>
            <div className="row-end"><label htmlFor={name}>{label}</label>
              <span className="limit">{Array.from(values[name]).length}/{max}</span>
            </div>
            {name === 'title' ? <input {...props}/> : <textarea {...props} rows={3}/>}
            {hint(name)}
          </div>
        })}
      </fieldset>
      <div className="form-aside">
        <Similar key={JSON.stringify(draft)} draft={draft} persona={data.active.key} saving={saving}/>
        <fieldset className="panel classification" disabled={saving}>
          <h2><Layers size={18}/>Classification</h2>
          <div className="field"><label htmlFor="department_id">Department</label>
            <Choice id="department_id" label="Department" options={data.departments} prompt="Select department"
              value={values.department_id} invalid={!!errors.department_id} change={v => change('department_id',v)}/>
            {hint('department_id')}
          </div>
          <div className="field">
            <CategoryHelp key={JSON.stringify(draft)} persona={data.active.key} draft={draft}
              categories={data.categories} selected={values.category_id}
              saving={saving} apply={value => change('category_id', value)}>
              <Choice id="category_id" label="Category" options={data.categories} prompt="Select category"
                value={values.category_id} invalid={!!errors.category_id} change={v => change('category_id',v)}/>
              {hint('category_id')}
            </CategoryHelp>
          </div>
          <div className="field"><label htmlFor="challenge_id">Challenge <span>(optional)</span></label>
            <Choice id="challenge_id" label="Challenge" prompt="No challenge"
              options={[...(invalidLink ? [{id: values.challenge_id, name:'Unavailable challenge'}] : []),
                        ...open.map(c => ({id:c.id,name:c.title}))]}
              value={values.challenge_id} invalid={!!errors.challenge_id} change={v => change('challenge_id',v)}/>
            {hint('challenge_id')}
            {invalidLink && <button className="text-link mt-2" type="button" onClick={() => change('challenge_id','')}>Remove unavailable challenge</button>}
            {current && <p className="form-context">{current.title} · {current.objective}</p>}
          </div>
        </fieldset>
        <p className="form-note">Submitting as <strong>{data.active.name}</strong>. Your proposal will be visible to all demo participants.</p>
        {message && <div className="notice" role="alert">{message}</div>}
        <div className="form-actions">
          <button className="secondary" type="button" disabled={saving} onClick={() => navigate(cancelTo)}>Cancel</button>
          <button type="submit" className="primary" disabled={saving}>{saving ? 'Submitting…' : 'Submit Idea'}<ArrowRight size={17}/></button>
        </div>
      </div>
    </form>
  </>
}
