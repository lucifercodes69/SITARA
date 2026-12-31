import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BrowserRouter, Routes, Route, NavLink, Link, useNavigate, useParams, useLocation } from 'react-router-dom'
import { motion, AnimatePresence, MotionConfig } from 'motion/react'
import { LayoutDashboard, Grid3x3, FileText, Image, Files, Archive, QrCode, History, Bookmark, Heart, Settings, Menu, PanelLeftClose, Search, X, Sun, Moon, Minimize2, Plus } from 'lucide-react'
import Workspace from './pages/Workspace'
import { TextTool, ZipCreate, ZipExtract, Qr } from './pages/LocalTools'
import { TOOLS, CATEGORIES, search, type Tool, type Category } from './tools'
import { startCursorEffects, wipeTheme } from './lib/fx'
import { useStored, API, DESKTOP, EMPTY, NO_ACTIVITY, outputs, download, type Activity } from './lib/store'

// The scanner and barcode libraries are large, so these pages load only when opened.
const more = (name: 'Cropper' | 'ImageMeta' | 'CodeReader' | 'BarcodeMaker' | 'FileSplitter' | 'PdfInspector') => lazy(() => import('./pages/MoreTools').then(m => ({ default: m[name] })))
const [Cropper, ImageMeta, CodeReader, BarcodeMaker, FileSplitter, PdfInspector] = (['Cropper', 'ImageMeta', 'CodeReader', 'BarcodeMaker', 'FileSplitter', 'PdfInspector'] as const).map(more)
const Annotate = lazy(() => import('./pages/Annotate'))
const VIEWS = { text: TextTool, zip: ZipCreate, unzip: ZipExtract, qr: Qr, crop: Cropper, imgmeta: ImageMeta, reader: CodeReader, barcode: BarcodeMaker, filesplit: FileSplitter, inspect: PdfInspector, annotate: Annotate }
const ICON = { pdf: FileText, image: Image, document: Files, archive: Archive, code: QrCode }

function ToolCard({ tool }: { tool: Tool }) {
  const [favs, setFavs] = useStored<string[]>('favs', EMPTY)
  const [mine, setMine] = useStored<string[]>('mine', EMPTY)
  const Icon = tool.op?.includes('compress') ? Minimize2 : ICON[tool.cat]
  const toggle = (l: string[]) => l.includes(tool.id) ? l.filter(x => x !== tool.id) : [...l, tool.id]
  const body = <><span className="tile"><Icon size={20} /></span><h3>{tool.name}</h3><p className="muted small">{tool.desc}</p>
    <span className="chip">{tool.planned ? 'Coming later' : CATEGORIES[tool.cat]}</span></>
  if (tool.planned) return <div className="glass card planned" aria-disabled="true">{body}</div>
  return (
    <motion.div className="glass card" whileHover={{ y: -4 }}>
      <Link to={`/tool/${tool.id}`}>{body}</Link>
      <div className="card-actions">
        <button className="icon" aria-label="Add to My Tools" title={mine.includes(tool.id) ? 'Remove from My Tools' : 'Add to My Tools'} onClick={() => setMine(toggle)}>{mine.includes(tool.id) ? <Bookmark size={16} className="accent" fill="currentColor" /> : <Plus size={16} />}</button>
        <motion.button whileTap={{ scale: 1.4 }} className="icon" aria-label="Favorite" aria-pressed={favs.includes(tool.id)} onClick={() => setFavs(toggle)}>
          <Heart size={16} className={favs.includes(tool.id) ? 'accent' : ''} fill={favs.includes(tool.id) ? 'currentColor' : 'none'} /></motion.button>
      </div>
    </motion.div>
  )
}
const Grid = ({ tools, empty }: { tools: Tool[]; empty?: string }) =>
  tools.length ? <div className="grid">{tools.map(t => <ToolCard key={t.id} tool={t} />)}</div> : <p className="glass notice muted">{empty ?? 'No tools found.'}</p>

function GlobalSearch() {
  const [q, setQ] = useState(''), [sel, setSel] = useState(0), [open, setOpen] = useState(false)
  const ref = useRef<HTMLInputElement>(null), nav = useNavigate()
  const hits = q.trim() ? search(q).slice(0, 7) : []
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ref.current?.focus() } }
    addEventListener('keydown', key); return () => removeEventListener('keydown', key)
  }, [])
  const go = (t?: Tool) => { if (t && !t.planned) { setQ(''); ref.current?.blur(); nav(`/tool/${t.id}`) } }
  return (
    <div className="search">
      <div className="glass searchbar"><Search size={18} />
        <input ref={ref} value={q} placeholder="Search tools: “compress PDF”, “jpg to webp”…" aria-label="Search tools"
          onChange={e => { setQ(e.target.value); setSel(0); setOpen(true) }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel(Math.min(sel + 1, hits.length - 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel(Math.max(sel - 1, 0)) }
            if (e.key === 'Enter') go(hits[sel])
            if (e.key === 'Escape') { setQ(''); ref.current?.blur() }
          }} />
        {q ? <button className="icon" aria-label="Clear search" onClick={() => setQ('')}><X size={16} /></button> : <kbd>Ctrl K</kbd>}
      </div>
      {open && q.trim() && <ul className="glass menu">
        {hits.map((t, i) => <li key={t.id} className={i === sel ? 'on' : ''} onMouseDown={e => { e.preventDefault(); go(t) }}>{t.name}<span className="muted small">{t.planned ? 'Coming later' : CATEGORIES[t.cat]}</span></li>)}
        {!hits.length && <li className="muted">No tool matches “{q}”.</li>}
      </ul>}
    </div>
  )
}

function ActivityTable() {
  const [list, set] = useStored<Activity[]>('activity', NO_ACTIVITY)
  const [hold, setHold] = useState<number>()
  return (
    <section className="stack">
      <div className="row between"><h2>Recent activity</h2>
        {!!list.length && <button className="btn ghost hold" onPointerDown={() => setHold(window.setTimeout(() => { outputs.clear(); set(() => []) }, 900))} onPointerUp={() => clearTimeout(hold)} onPointerLeave={() => clearTimeout(hold)}
          onKeyDown={e => { if (e.key === 'Enter' && confirm('Clear history?')) set(() => []) }}>Hold to clear</button>}</div>
      {!list.length ? <p className="glass notice muted">Nothing yet. Files you process will show up here.</p>
        : <div className="glass table"><table><thead><tr><th>File name</th><th>Tool</th><th>Date</th><th>Status</th><th>Action</th></tr></thead><tbody>
          {list.map(a => { const out = outputs.get(a.id); return <tr key={a.id}><td>{a.file}</td><td>{a.tool}</td><td>{new Date(a.date).toLocaleString()}</td>
            <td><span className={`badge ${a.status === 'Failed' ? 'bad' : ''}`}>{a.status}</span></td>
            <td>{out ? <button className="btn" onClick={() => download(out.blob, out.name)}>Download</button> : <span className="muted small">{a.status === 'Failed' ? '—' : 'No longer stored'}</span>}</td></tr> })}
        </tbody></table></div>}
    </section>
  )
}

function Dashboard() {
  const [filter, setFilter] = useState<Category | 'all'>('all')
  const [recent] = useStored<string[]>('recent', EMPTY)
  const [server, setServer] = useState<boolean>()
  useEffect(() => { fetch(`${API}/api/health`).then(r => setServer(r.ok), () => setServer(false)) }, [])
  const hour = new Date().getHours()
  const match = (t: Tool) => filter === 'all' || t.cat === filter
  const byId = (ids: string[]) => ids.map(id => TOOLS.find(t => t.id === id)!).filter(Boolean)
  return (
    <div className="stack wide">
      <div className="row between"><div><h1>Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}</h1><p className="muted">Compress, convert and organize your files.</p></div>
        <span className="status"><i className={server === false ? 'down' : ''} />{server == null ? 'Starting…' : DESKTOP ? (server ? 'Works offline' : 'Engine stopped, restart the app') : server ? 'Processing server online' : 'Processing server offline'}</span></div>
      <GlobalSearch />
      <div className="tabs">{(['all', ...Object.keys(CATEGORIES)] as (Category | 'all')[]).map(c =>
        <button key={c} className={filter === c ? 'on' : ''} onClick={() => setFilter(c)}>{filter === c && <motion.span layoutId="pill" className="pill" />}<span>{c === 'all' ? 'All' : CATEGORIES[c]}</span></button>)}</div>
      <section className="stack"><h2>Popular tools</h2><Grid tools={TOOLS.filter(t => t.popular && match(t))} empty="No popular tools in this category yet." /></section>
      {!!recent.length && <section className="stack"><h2>Recently used</h2><Grid tools={byId(recent).filter(match).slice(0, 4)} empty="None in this category." /></section>}
      <ActivityTable />
      <section className="stack"><h2>All tools</h2><Grid tools={TOOLS.filter(match)} /></section>
    </div>
  )
}

function Listing({ title, tools, empty }: { title: string; tools: Tool[]; empty?: string }) {
  return <div className="stack wide"><h1>{title}</h1><GlobalSearch /><Grid tools={tools} empty={empty} /></div>
}
function Saved({ k, title, empty }: { k: string; title: string; empty: string }) {
  const [ids] = useStored<string[]>(k, EMPTY)
  return <Listing title={title} tools={TOOLS.filter(t => ids.includes(t.id))} empty={empty} />
}
function CategoryPage() {
  const cat = useParams().cat as Category
  return <Listing title={CATEGORIES[cat] ?? 'Not found'} tools={TOOLS.filter(t => t.cat === cat)} />
}
function ToolPage() {
  const tool = TOOLS.find(t => t.id === useParams().id && !t.planned)
  const [, setRecent] = useStored<string[]>('recent', EMPTY)
  useEffect(() => { if (tool) setRecent(l => [tool.id, ...l.filter(x => x !== tool.id)].slice(0, 8)) }, [tool?.id])
  if (!tool) return <div className="stack"><h1>Tool not available</h1><Link to="/" className="accent">Back to dashboard</Link></div>
  const View = tool.kind && tool.kind !== 'process' ? VIEWS[tool.kind] : Workspace
  return <Suspense fallback={<div className="glass skeleton" />}><View key={tool.id} tool={tool} /></Suspense>
}

// Pages cross-fade. The old page keeps its scroll position while it fades out.
const FADE = {
  enter: { opacity: 0 },
  center: { opacity: 1, transition: { duration: .45, delay: .12, ease: [.4, 0, .2, 1] as const } },
  exit: (scroll: number) => ({ opacity: 0, y: [-scroll, -scroll], transition: { opacity: { duration: .25, ease: [.4, 0, .2, 1] as const }, y: { duration: 0 } } }),
}

function Layout() {
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useStored<boolean>('collapsed', false)
  const [theme, setTheme] = useStored<string>('theme', 'dark')
  const route = useLocation()
  const { pathname } = route
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  useEffect(startCursorEffects, [])
  const toggleTheme = (e: React.MouseEvent) => {
    const next = theme === 'light' ? 'dark' : 'light'
    wipeTheme(next, () => setTheme(() => next), e.currentTarget)
  }
  useEffect(() => { setOpen(false) }, [pathname])
  const [page, setPage] = useState({ path: pathname, scroll: 0 })
  if (page.path !== pathname) setPage({ path: pathname, scroll: scrollY })
  const first = useRef(page.path)
  useLayoutEffect(() => {
    scrollTo(0, 0)
    // While pages change, costly effects are paused (see .sliding in styles.css and fx.tsx).
    if (page.path !== first.current) { first.current = ''; document.documentElement.classList.add('sliding') }
  }, [page.path])
  const links: [string, string, typeof Menu][] = [['/', 'Dashboard', LayoutDashboard], ['/all', 'All Tools', Grid3x3], ...(Object.keys(CATEGORIES) as Category[]).map(c => [`/category/${c}`, CATEGORIES[c], ICON[c]] as [string, string, typeof Menu]),
    ['/recent', 'Recent Files', History], ['/my-tools', 'My Tools', Bookmark], ['/favorites', 'Favorites', Heart], ['/settings', 'Settings', Settings]]
  return (
    <div className={`app ${collapsed ? 'collapsed' : ''}`}>
      <div className="ambient" aria-hidden><i /><i /><i /></div>
      <button className="glass burger" aria-label="Open menu" onClick={() => setOpen(true)}><Menu /></button>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <nav className={`glass sidebar ${open ? 'open' : ''}`}>
        <Link to="/" className="brand" aria-label="SITARA home">
          <img className="mark on-dark" src="/mark-dark.png" alt="" /><img className="mark on-light" src="/mark-light.png" alt="" />
          <img className="label word on-dark" src="/word-dark.png" alt="SITARA" /><img className="label word on-light" src="/word-light.png" alt="SITARA" />
          <small className="label muted">v2.6</small></Link>
        {links.map(([to, label, Icon]) => <NavLink key={to} to={to} end title={label}>{({ isActive }) => <>
          {isActive && <motion.span layoutId="nav-pill" className="nav-pill" transition={{ duration: .5, ease: [.32, .72, 0, 1] }} />}
          <Icon size={18} /><span className="label">{label}</span></>}</NavLink>)}
        <div className="bottom">
          <button className="side-toggle" onClick={() => setCollapsed(v => !v)} title="Collapse sidebar"><PanelLeftClose size={18} /><span className="label">Collapse</span></button>
        </div>
      </nav>
      <button className="glass theme-orb" onClick={toggleTheme} aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'} title={theme === 'light' ? 'Dark mode' : 'Light mode'}>
        <AnimatePresence initial={false}>
          <motion.span key={theme} initial={{ rotate: -120, scale: 0, opacity: 0 }} animate={{ rotate: 0, scale: 1, opacity: 1 }} exit={{ rotate: 120, scale: 0, opacity: 0 }} transition={{ duration: .7, ease: [.32, .72, 0, 1] }}>
            {theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}
          </motion.span>
        </AnimatePresence>
      </button>
      <main>
        <AnimatePresence mode="popLayout" initial={false} custom={page.scroll}>
        <motion.div key={pathname} className="page" custom={page.scroll} variants={FADE} initial="enter" animate="center" exit="exit"
          onAnimationComplete={name => { if (name === 'center') document.documentElement.classList.remove('sliding') }}>
          <Routes location={route}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/all" element={<Listing title="All tools" tools={TOOLS} />} />
            <Route path="/category/:cat" element={<CategoryPage />} />
            <Route path="/tool/:id" element={<ToolPage />} />
            <Route path="/recent" element={<div className="stack wide"><h1>Recent files</h1><ActivityTable /></div>} />
            <Route path="/my-tools" element={<Saved k="mine" title="My tools" empty="Use the + on a tool card to add it here." />} />
            <Route path="/favorites" element={<Saved k="favs" title="Favorites" empty="Tap the heart on a tool card to save it." />} />
            <Route path="/settings" element={<div className="stack"><h1>Settings</h1>
              <div className="glass panel row between"><span>Theme</span><button className="btn" onClick={toggleTheme}>{theme === 'light' ? 'Light' : 'Dark'}</button></div>
              <div className="glass panel row between"><span>History, favorites and My Tools (stored in this browser)</span><button className="btn" onClick={() => { if (confirm('Erase all saved preferences and history?')) { Object.keys(localStorage).filter(k => k.startsWith('mt:')).forEach(k => localStorage.removeItem(k)); location.reload() } }}>Erase</button></div></div>} />
            <Route path="*" element={<div className="stack"><h1>Page not found</h1><Link to="/" className="accent">Back to dashboard</Link></div>} />
          </Routes>
        </motion.div>
        </AnimatePresence>
      </main>
    </div>
  )
}
export default () => <MotionConfig reducedMotion="user"><BrowserRouter><Layout /></BrowserRouter></MotionConfig>
