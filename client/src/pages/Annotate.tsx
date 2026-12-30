import { useEffect, useRef, useState } from 'react'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { Highlighter, Type, Pencil, Square, Minus, ArrowUpRight, Undo2, Trash2, ChevronLeft, ChevronRight, Download, Loader2 } from 'lucide-react'
import type { Tool } from '../tools'
import { Dropzone, Shell } from './Workspace'
import { DESKTOP, download, logActivity, processFiles, type Result } from '../lib/store'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

type Kind = 'highlight' | 'text' | 'pen' | 'box' | 'line' | 'arrow'
// Points are in PDF units, measured from the top-left corner of the page as it is shown.
interface Mark { kind: Kind; page: number; points: [number, number][]; color: string; size: number; text?: string }

const TOOLS: [Kind, string, typeof Type][] = [['highlight', 'Highlight', Highlighter], ['text', 'Text', Type], ['pen', 'Draw', Pencil], ['box', 'Box', Square], ['line', 'Line', Minus], ['arrow', 'Arrow', ArrowUpRight]]
const COLORS = ['#facc15', '#ef4444', '#2563eb', '#16a34a', '#111111']

function Shape({ m }: { m: Mark }) {
  const [a, b = m.points[0]] = m.points
  if (m.kind === 'text') return <text x={a[0]} y={a[1]} fill={m.color} fontSize={m.size} fontFamily="Helvetica, Arial, sans-serif">{m.text}</text>
  if (m.kind === 'pen') return <polyline points={m.points.join(' ')} fill="none" stroke={m.color} strokeWidth={m.size} strokeLinecap="round" strokeLinejoin="round" />
  const box = { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), width: Math.abs(b[0] - a[0]), height: Math.abs(b[1] - a[1]) }
  if (m.kind === 'highlight') return <rect {...box} fill={m.color} opacity={.4} style={{ mixBlendMode: 'multiply' }} />
  if (m.kind === 'box') return <rect {...box} fill="none" stroke={m.color} strokeWidth={m.size} />
  const t = Math.atan2(b[1] - a[1], b[0] - a[0]), head = 6 + m.size * 2
  const wing = (d: number) => <line x1={b[0]} y1={b[1]} x2={b[0] - head * Math.cos(t + d)} y2={b[1] - head * Math.sin(t + d)} />
  return <g stroke={m.color} strokeWidth={m.size} strokeLinecap="round">
    <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />{m.kind === 'arrow' && <>{wing(.45)}{wing(-.45)}</>}
  </g>
}

export default function Annotate({ tool }: { tool: Tool }) {
  const [file, setFile] = useState<File>()
  const [doc, setDoc] = useState<pdfjs.PDFDocumentProxy>()
  const [page, setPage] = useState(1)
  const [dims, setDims] = useState({ w: 0, h: 0 })
  const [kind, setKind] = useState<Kind>('highlight')
  const [color, setColor] = useState(COLORS[0])
  const [width, setWidth] = useState(3)
  const [fontSize, setFontSize] = useState(16)
  const [text, setText] = useState('')
  const [marks, setMarks] = useState<Mark[]>([])
  const [draft, setDraft] = useState<Mark>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [out, setOut] = useState<Result>()
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawing = useRef<Mark>(null)

  useEffect(() => () => { void doc?.loadingTask.destroy() }, [doc])

  async function open(f?: File) {
    if (!f) return
    setError(''); setBusy(true); setDoc(undefined); setMarks([]); setOut(undefined); setPage(1); setDims({ w: 0, h: 0 })
    try {
      setDoc(await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise)
      setFile(f)
    } catch (e: any) {
      setError(e?.name === 'PasswordException' ? 'This PDF is encrypted. Use Unlock PDF first.' : 'Could not open this PDF.')
    }
    setBusy(false)
  }

  useEffect(() => {
    if (!doc) return
    let task: pdfjs.RenderTask | undefined, stale = false
    void doc.getPage(page).then(p => {
      if (stale) return
      const base = p.getViewport({ scale: 1 })
      setDims({ w: base.width, h: base.height })
      // Render sharp enough for zoomed screens without creating a huge canvas.
      const viewport = p.getViewport({ scale: Math.min(2.5, 1600 / Math.max(base.width, base.height)) })
      const c = canvas.current!
      c.width = viewport.width; c.height = viewport.height
      task = p.render({ canvas: c, viewport })
      task.promise.catch(() => {})
    })
    return () => { stale = true; task?.cancel() }
  }, [doc, page])

  const point = (e: React.PointerEvent<SVGSVGElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect()
    const clamp = (v: number) => Math.min(1, Math.max(0, v))
    return [Math.round(clamp((e.clientX - r.left) / r.width) * dims.w * 10) / 10, Math.round(clamp((e.clientY - r.top) / r.height) * dims.h * 10) / 10]
  }
  const add = (m: Mark) => { setMarks(l => [...l, m]); setOut(undefined) }

  function down(e: React.PointerEvent<SVGSVGElement>) {
    if (!e.isPrimary || e.button > 0) return
    const p = point(e)
    if (kind === 'text') {
      if (!text.trim()) return setError('Type the text first, then click on the page.')
      setError('')
      return add({ kind, page, points: [p], color, size: fontSize, text: text.trim() })
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    drawing.current = { kind, page, points: [p], color, size: width }
    setDraft(drawing.current)
  }
  function move(e: React.PointerEvent<SVGSVGElement>) {
    const d = drawing.current
    if (!d) return
    const p = point(e), last = d.points.at(-1)!
    if (d.kind === 'pen' && Math.hypot(p[0] - last[0], p[1] - last[1]) < 1.5) return
    drawing.current = { ...d, points: d.kind === 'pen' ? [...d.points, p] : [d.points[0], p] }
    setDraft(drawing.current)
  }
  function up() {
    const d = drawing.current
    drawing.current = null; setDraft(undefined)
    if (d && d.points.length > 1) add(d)
  }
  const choose = (k: Kind) => {
    setKind(k); setError('')
    if (k === 'highlight') setColor(COLORS[0]); else if (color === COLORS[0]) setColor(COLORS[1])
  }

  async function save() {
    setBusy(true); setError(''); setOut(undefined)
    try {
      const r = await processFiles('pdf-annotate', [file!], { marks }, () => {}, new AbortController().signal)
      setOut(r)
      logActivity({ file: file!.name, tool: tool.name, status: 'Completed' }, { blob: r.blob, name: r.name })
    } catch (e: any) { setError(e.message) }
    setBusy(false)
  }

  return (
    <Shell tool={tool}>
      <p className="muted small">{DESKTOP ? 'Everything happens on this computer. Nothing is sent over the internet.' : 'The page is shown in your browser. The PDF is uploaded only when you save, and the temporary copy is deleted when the request finishes.'}</p>
      <Dropzone accept=".pdf" onFiles={f => open(f[0])} label={`PDF up to ${DESKTOP ? 500 : 50} MB`} compact={!!doc} action="Open another PDF" />
      {error && <p className="glass notice err">{error}</p>}
      {busy && !doc && <p className="glass notice"><Loader2 className="spin" /></p>}
      {doc && <>
        <div className="glass panel row toolbar">
          {TOOLS.map(([k, label, Icon]) => <button key={k} className={`btn ${kind === k ? 'primary' : ''}`} aria-pressed={kind === k} onClick={() => choose(k)}><Icon size={16} /> {label}</button>)}
          <span className="row swatches">{COLORS.map(c => <button key={c} aria-label={`Colour ${c}`} aria-pressed={color === c} style={{ background: c }} onClick={() => setColor(c)} />)}</span>
          {kind === 'text' ? <>
            <input type="text" value={text} maxLength={200} onChange={e => setText(e.target.value)} placeholder="Type, then click on the page" aria-label="Text to place" />
            <label className="check">Size <input type="number" min={6} max={96} value={fontSize} onChange={e => setFontSize(Math.min(96, Math.max(6, Number(e.target.value) || 16)))} /></label>
          </> : kind !== 'highlight' && <label className="check">Thickness <input type="range" min={1} max={12} value={width} onChange={e => setWidth(+e.target.value)} /></label>}
        </div>
        <div className="row between">
          <div className="row">
            <button className="btn" disabled={page <= 1} aria-label="Previous page" onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></button>
            <span className="small">Page {page} of {doc.numPages}</span>
            <button className="btn" disabled={page >= doc.numPages} aria-label="Next page" onClick={() => setPage(page + 1)}><ChevronRight size={16} /></button>
          </div>
          <div className="row">
            <button className="btn" disabled={!marks.length} onClick={() => { setPage(marks.at(-1)!.page); setMarks(marks.slice(0, -1)); setOut(undefined) }}><Undo2 size={16} /> Undo</button>
            <button className="btn" disabled={!marks.some(m => m.page === page)} onClick={() => { setMarks(marks.filter(m => m.page !== page)); setOut(undefined) }}><Trash2 size={16} /> Clear page</button>
          </div>
        </div>
        <div className="glass panel cropwrap">
          <div className="sheet" style={{ aspectRatio: dims.w ? `${dims.w} / ${dims.h}` : undefined }}>
            <canvas ref={canvas} />
            {!!dims.w && <svg viewBox={`0 0 ${dims.w} ${dims.h}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
              {marks.filter(m => m.page === page).map((m, i) => <Shape key={i} m={m} />)}
              {draft && <Shape m={draft} />}
            </svg>}
          </div>
        </div>
        <div className="row">
          <button className="btn primary big" disabled={busy || !marks.length} onClick={save}>{busy && <Loader2 className="spin" size={16} />} Save PDF ({marks.length} mark{marks.length === 1 ? '' : 's'})</button>
          {out && <button className="btn primary big" onClick={() => download(out.blob, out.name)}><Download size={16} /> Download</button>}
        </div>
      </>}
    </Shell>
  )
}
