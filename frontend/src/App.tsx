import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, matchPath, Navigate, NavLink, useBlocker, useLocation, useNavigate } from 'react-router-dom'
import {
  Check, ChevronDown, ChevronRight, ClipboardCheck, FlaskConical, LayoutDashboard,
  Lightbulb, Menu, PanelLeft, RotateCw, SquarePen, Target, X,
} from 'lucide-react'
import { loadWorkspace, type Key, type Persona, type Workspace } from './api'
import { Dashboard } from './pages'
import { Challenges, ChallengeDetail } from './Challenges'
import { IdeaDetail } from './IdeaDetail'
import { Explore } from './Explore'
import { Submit } from './Submit'
import { LeaveGuard } from './shared'

const Management = lazy(() => import('./Management'))

const pages = [
  { path: '/', title: 'Dashboard', icon: LayoutDashboard },
  { path: '/ideas', title: 'Explore Ideas', icon: Lightbulb, module: 'ideas' },
  { path: '/ideas/:id', title: 'Idea details', module: 'idea' },
  { path: '/challenges', title: 'Challenges', icon: Target, module: 'challenges' },
  { path: '/challenges/:id', title: 'Challenge details', module: 'challenge' },
  { path: '/submit', title: 'Submit Idea', icon: SquarePen, module: 'submit' },
  { path: '/manage', title: 'Innovation Management', icon: ClipboardCheck, module: 'manage', role: 'manager' },
  { path: '/manage/:id', title: 'Proposal review', module: 'review', role: 'manager' },
] as const

function Sidebar({ role, close }: { role: Key; close?: () => void }) {
  return <>
    <div className="brand">
      <Link to="/" aria-label="Innovation Hub home" onClick={close}>
        <img src="/mark.svg" alt="" width={32} height={32}/>Innovation Hub
      </Link>
      {close && <button className="bare" aria-label="Close navigation" onClick={close}><X size={20}/></button>}
    </div>
    <nav aria-label="Main navigation">
      <p className="nav-label">Workspace</p>
      {pages.map(page => {
        if (!('icon' in page) || ('role' in page && page.role !== role)) return null
        const Icon = page.icon
        return <NavLink onClick={close} key={page.path} to={page.path} title={page.title}>
          <Icon size={19}/><span>{page.path === '/manage' ? 'Manage Innovation' : page.title}</span>
        </NavLink>
      })}
    </nav>
    <div className="footnote" title="Fictional demo data">
      <FlaskConical size={17}/><span>Fictional demo data</span>
    </div>
  </>
}

function Avatar({ person }: { person: Persona }) {
  return <span aria-hidden="true" className={'avatar ' + person.key}>
    {person.name.split(' ').map(word => word[0]).join('')}
  </span>
}

function Selector({ data, change }: { data: Workspace; change: (key: Key) => void }) {
  const [open, setOpen] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const active = data.active
  useEffect(() => {
    if (!open) return
    const outside = (event: Event) => {
      if (!area.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])
  return <div ref={area} className="relative" onKeyDown={e => {
    if (e.key === 'Escape') { setOpen(false); trigger.current?.focus() }
  }}>
    <button className="identity" aria-label={'Switch demo persona, ' + active.name + ', ' + active.role}
            aria-expanded={open} ref={trigger} onClick={() => setOpen(!open)}>
      <Avatar person={active}/>
      <span className="who"><strong>{active.name}</strong>{active.role}</span>
      <ChevronDown size={16} />
    </button>
    {open && <div className="people panel">
      <h2>Switch demo persona</h2>
      {data.personas.map(person =>
        <button key={person.key} aria-pressed={active.key === person.key}
                onClick={() => { setOpen(false); trigger.current?.focus(); change(person.key) }}>
          <Avatar person={person}/>
          <span className="who"><strong>{person.name}</strong>{person.role}</span>
          {person.key === active.key && <Check className="ml-auto text-accent" size={17}/>}
        </button>)}
    </div>}
  </div>
}

function Shell({ data, change }: { data: Workspace; change: (key: Key) => void }) {
  const [collapsed, setCollapsed] = useState(false)
  const [connected, setConnected] = useState(true)
  const drawer = useRef<HTMLDialogElement>(null)
  const location = useLocation()
  const role = data.active.key
  const page = pages.find(route => matchPath(route.path, location.pathname))
  useEffect(() => {
    const check = async () => {
      if (document.hidden) return
      try {
        const result = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(4500) })
        setConnected(result.ok && (await result.json()).database === 'ready')
      } catch { setConnected(false) }
    }
    const interval = window.setInterval(check, 30000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  useEffect(() => {
    drawer.current?.close()
    document.title = (page?.title ?? 'Dashboard') + ' | Innovation Hub'
    window.scrollTo(0, 0)
  }, [page, location.pathname])
  if (!page || ('role' in page && page.role !== role)) return <Navigate to="/" replace/>
  const id = matchPath(page.path, location.pathname)?.params.id || ''
  function renderPage(route: typeof pages[number]) {
    if (!('module' in route)) return <Dashboard data={data}/>
    switch (route.module) {
      case 'ideas': return <Explore data={data}/>
      case 'idea': return <IdeaDetail key={id} persona={role} id={id}/>
      case 'challenges': return <Challenges persona={role}/>
      case 'challenge': return <ChallengeDetail key={id} persona={role} id={id}/>
      case 'submit': return <Submit key={location.search} data={data}/>
      default: return <Suspense fallback={<div role="status">Opening workspace…</div>}>
        <Management key={id} id={id} data={data}/>
      </Suspense>
    }
  }
  return <div className={'shell' + (collapsed ? ' collapsed' : '')}>
    <a className="skip" href="#content">Skip to content</a>
    <aside className="rail"><Sidebar role={role}/></aside>
    <dialog ref={drawer} aria-label="Navigation" onClick={e => {
      if (e.target === drawer.current) drawer.current?.close()
    }}>
      <div className="mobile-rail"><Sidebar role={role} close={() => drawer.current?.close()}/></div>
    </dialog>
    <div className="min-w-0">
      <header className="topbar">
        <button className="desktop-toggle bare" aria-label="Toggle sidebar" aria-expanded={!collapsed}
                onClick={() => setCollapsed(!collapsed)}><PanelLeft size={19}/></button>
        <button className="mobile-toggle bare" aria-label="Open navigation" onClick={() => drawer.current?.showModal()}>
          <Menu size={21}/></button>
        <div className="crumb"><span>Iskraemeco</span><ChevronRight size={14}/><strong>{page.title}</strong></div>
        <span className="demo-flag">Fictional demo data</span>
        <div className={'connection ml-auto' + (connected ? '' : ' offline')} role="status">
          <span/>{connected ? 'Connected' : 'Offline'}
        </div>
        <Selector data={data} change={change}/>
      </header>
      <main id="content">
        {!connected && <p className="offline-message" role="alert">
          The local API is offline. Showing the last loaded preview.
        </p>}
        {renderPage(page)}
      </main>
    </div>
  </div>
}

export function App() {
  const [key, setKey] = useState<Key>(() => sessionStorage.getItem('persona') === 'manager' ? 'manager' : 'employee')
  const [data, setData] = useState<Workspace>()
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  const navigate = useNavigate()
  const guard = useRef<() => boolean>(() => true)
  const blocker = useBlocker(({currentLocation, nextLocation}) =>
    (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search)
    && !guard.current())
  useEffect(() => {
    if (blocker.state === 'blocked') blocker.reset()
  }, [blocker])
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 7000)
    let current = true
    loadWorkspace(key, controller.signal)
      .then(result => { if (current) setData(result) })
      .catch(() => { if (current) setFailed(true) })
      .finally(() => clearTimeout(timer))
    return () => { current = false; clearTimeout(timer); controller.abort() }
  }, [key, attempt])

  function change(next: Key) {
    if (key === next || !guard.current()) return
    guard.current = () => true
    sessionStorage.setItem('persona', next)
    setData(undefined)
    setKey(next)
    navigate('/', { replace: true })
  }

  if (data && data.active.key === key) return <LeaveGuard.Provider value={guard}>
    <Shell data={data} change={change}/>
  </LeaveGuard.Provider>
  return <div className="grid min-h-screen place-items-center p-6">
    <section className="panel placeholder" role="status">
      <img src="/mark.svg" width={38} height={38} alt=""/>
      <h2>{failed ? 'Workspace unavailable' : 'Opening Innovation Hub…'}</h2>
      {failed && <>
        <p>Check that the local API is running, then reconnect.</p>
        <button className="primary mt-5" onClick={() => { setFailed(false); retry(attempt + 1) }}>
          <RotateCw size={16}/>Try again
        </button>
        {key === 'manager' && <button className="text-link" onClick={() => { setFailed(false); change('employee') }}>
          Return to Employee
        </button>}
      </>}
    </section>
  </div>
}
