import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { motion, animate } from 'motion/react'
import { Upload, X, RotateCw, ArrowUp, ArrowDown, Download, Check, Loader2, FileText, Plus } from 'lucide-react'
import JSZip from 'jszip'
import type { Tool } from '../tools'
import { DESKTOP, processFiles, download, size, logActivity, type Result } from '../lib/store'

interface Item { id: string; file: File; url?: string; rotate: number; state: 'ready' | 'working' | 'done' | 'error'; upload: number; result?: Result; error?: string }
const MAX_MB = DESKTOP ? 500 : 50
const MAX = MAX_MB * 1048576

export function Dropzone({ accept, multiple, label, onFiles, compact, action = 'Add more' }: { accept?: string; multiple?: boolean; label: string; onFiles: (f: File[]) => void; compact?: boolean; action?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  return (
    <div className={`glass drop ${over ? 'over' : ''} ${compact ? 'compact' : ''}`}
      onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); const f = [...e.dataTransfer.files]; onFiles(multiple ? f : f.slice(0, 1)) }}>
      {!compact && <><Upload size={34} className="accent" /><h3>Drop {multiple ? 'files' : 'a file'} here</h3></>}
      <button className="btn primary" onClick={() => input.current?.click()}>{compact ? <><Plus size={16} /> {action}</> : 'Browse files'}</button>
      {!compact && <p className="muted">{label}</p>}
      <input ref={input} type="file" hidden accept={accept} multiple={multiple} onChange={e => { onFiles([...(e.target.files ?? [])]); e.target.value = '' }} />
    </div>
  )
}

function Odometer({ value, format }: { value: number; format: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { ref.current!.textContent = format(value); return }
    const c = animate(0, value, { duration: .7, onUpdate: v => { ref.current!.textContent = format(Math.round(v)) } })
    return () => c.stop()
  }, [value])
  return <span ref={ref}>{format(value)}</span>
}

function Compare({ before, after }: { before: string; after: Blob }) {
  const url = useMemo(() => URL.createObjectURL(after), [after])
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  const [pos, setPos] = useState(50)
  return (
    <div className="compare">
      <img src={url} alt="Compressed" />
      <img src={before} alt="Original" className="before" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} />
      <span className="tag left">Original</span><span className="tag right">Compressed</span>
      <input type="range" min={0} max={100} value={pos} onChange={e => setPos(+e.target.value)} aria-label="Compare original and compressed" />
    </div>
  )
}

export function Shell({ tool, children }: { tool: Tool; children: ReactNode }) {
  return (
    <div className="stack">
      <header><h1>{tool.name}</h1><p className="muted">{tool.desc}</p></header>
      {children}
    </div>
  )
}

export default function Workspace({ tool }: { tool: Tool }) {
  const [items, setItems] = useState<Item[]>([])
  const [opts, setOpts] = useState<Record<string, string>>(() => Object.fromEntries((tool.fields ?? []).map(f => [f.key, f.def ?? ''])))
  const [busy, setBusy] = useState(false)
  const [merged, setMerged] = useState<Result>()
  const [message, setMessage] = useState('')
  const [preview, setPreview] = useState<string>()
  const abort = useRef<AbortController>(null)
  const drag = useRef<number>(null)
  const combined = ['images-to-pdf', 'pdf-merge', 'pdf-add-images'].includes(tool.op!)
  const toPdf = tool.op === 'images-to-pdf'

  useEffect(() => () => abort.current?.abort(), [])
  const update = (id: string, p: Partial<Item>) => setItems(l => l.map(i => i.id === id ? { ...i, ...p } : i))
  const reset = () => { setMerged(undefined); setMessage(''); setItems(l => l.map(i => ({ ...i, state: 'ready', result: undefined, error: undefined, upload: 0 }))) }

  function add(files: File[]) {
    const exts = tool.accept?.split(',')
    const good = files.filter(f => f.size <= MAX && f.size > 0 && (!exts || exts.some(e => f.name.toLowerCase().endsWith(e))))
    const next = good.map(file => ({ id: crypto.randomUUID(), file, url: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined, rotate: 0, state: 'ready' as const, upload: 0 }))
    setMerged(undefined)
    setItems(l => tool.multiple ? [...l, ...next].slice(0, 100) : next.slice(0, 1))
    setMessage(good.length < files.length ? `${files.length - good.length} file(s) skipped: unsupported type, empty, or over ${MAX_MB} MB.` : '')
  }
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return
    const l = [...items]; const [x] = l.splice(from, 1); l.splice(to, 0, x); setItems(l); setMerged(undefined)
  }

  async function start() {
    setBusy(true); setMessage(''); setMerged(undefined)
    const ctl = (abort.current = new AbortController())
    const rows = combined ? [items] : items.map(i => [i])
    for (const group of rows) {
      if (ctl.signal.aborted) break
      group.forEach(i => update(i.id, { state: 'working', upload: 0, error: undefined, result: undefined }))
      const label = group.length > 1 ? `${group.length} files` : group[0].file.name
      try {
        const r = await processFiles(tool.op!, group.map(i => i.file), { ...opts, rotations: group.map(i => i.rotate) },
          p => group.forEach(i => update(i.id, { upload: p })), ctl.signal)
        group.forEach(i => update(i.id, { state: 'done', result: combined ? undefined : r }))
        if (combined) setMerged(r)
        logActivity({ file: label, tool: tool.name, status: 'Completed' }, r.notReduced ? undefined : { blob: r.blob, name: r.name })
      } catch (e: any) {
        group.forEach(i => update(i.id, { state: 'error', error: e.message }))
        if (combined) setMessage(e.message)
        if (!ctl.signal.aborted) logActivity({ file: label, tool: tool.name, status: 'Failed' })
      }
    }
    setBusy(false)
  }

  const finished = items.filter(i => i.result && !i.result.notReduced)
  async function zipAll() {
    const zip = new JSZip(), used = new Set<string>()
    for (const i of finished) {
      let name = i.result!.name, n = 2
      while (used.has(name)) name = i.result!.name.replace(/(\.[^.]+)$/, `-${n++}$1`)
      used.add(name); zip.file(name, i.result!.blob)
    }
    download(await zip.generateAsync({ type: 'blob' }), `${tool.id}-results.zip`)
  }
  // Puts every processed image into one PDF, keeping the compressed bytes.
  async function onePdf() {
    setBusy(true); setMessage('')
    try {
      const files = items.filter(i => i.result).map(i => new File([i.result!.blob], i.result!.name))
      const r = await processFiles('images-to-pdf', files, { pageSize: 'a4', orientation: 'auto', margin: 0, optimize: 'none' }, () => {}, new AbortController().signal)
      download(r.blob, r.name)
      logActivity({ file: `${files.length} images`, tool: 'Images to PDF', status: 'Completed' }, { blob: r.blob, name: r.name })
      setMessage(`PDF downloaded (${size(r.blob.size)}).`)
    } catch (e: any) { setMessage(e.message) }
    setBusy(false)
  }

  const total = items.reduce((s, i) => s + i.file.size, 0)
  const outTotal = finished.reduce((s, i) => s + i.result!.blob.size, 0)
  const inTotal = finished.reduce((s, i) => s + i.file.size, 0)
  const fields = (tool.fields ?? []).filter(f => !f.showIf || opts[f.showIf[0]] === f.showIf[1])

  return (
    <Shell tool={tool}>
      <p className="muted small">{DESKTOP ? 'Files are processed on this computer. Nothing is sent over the internet.' : "Files are uploaded to this app's server for processing and the temporary copies are deleted when each request finishes."}</p>
      {!items.length && <Dropzone accept={tool.accept} multiple={tool.multiple} onFiles={add} label={`${tool.formats} · up to ${MAX_MB} MB per file${DESKTOP ? '' : ', 200 MB per request'}`} />}
      {message && <p className="glass notice" role="status">{message}</p>}
      {!!items.length && <div className="work">
        <div className="stack">
          {items.map((it, idx) => (
            <motion.div layout key={it.id} className="glass file" draggable={!busy && tool.multiple}
              onDragStart={() => { drag.current = idx }} onDragOver={e => e.preventDefault()}
              onDrop={e => { e.preventDefault(); if (drag.current != null) move(drag.current, idx); drag.current = null }}>
              <div className="thumb">{it.url ? <img src={it.url} alt="" style={{ transform: `rotate(${it.rotate}deg)` }} /> : <FileText />}</div>
              <div className="info">
                <strong>{it.file.name}</strong>
                <span className="muted small">{it.file.name.split('.').pop()?.toUpperCase()} · {size(it.file.size)}</span>
                {it.state === 'working' && <span className="small accent">{it.upload < 1 ? `Uploading ${Math.round(it.upload * 100)}%` : 'Processing on server…'}</span>}
                {it.error && <span className="small err">{it.error}</span>}
                {it.result && !it.result.notReduced && <span className="small">
                  <b className="accent">→ <Odometer value={it.result.blob.size} format={size} /></b>{' '}
                  {it.result.blob.type !== 'application/zip' && tool.op?.includes('compress') && <span className="badge">{((1 - it.result.blob.size / it.file.size) * 100).toFixed(1)}% saved</span>}
                </span>}
                {it.result?.note && <span className="muted small">{it.result.note}</span>}
              </div>
              <div className="actions">
                {it.state === 'working' && <Loader2 className="spin" />}
                {it.state === 'done' && <Check className="accent" />}
                {toPdf && <button className="icon" disabled={busy} title="Rotate" onClick={() => { update(it.id, { rotate: (it.rotate + 90) % 360 }); setMerged(undefined) }}><RotateCw size={16} /></button>}
                {combined && <><button className="icon" disabled={busy} title="Move up" onClick={() => move(idx, idx - 1)}><ArrowUp size={16} /></button>
                  <button className="icon" disabled={busy} title="Move down" onClick={() => move(idx, idx + 1)}><ArrowDown size={16} /></button></>}
                {it.result && !it.result.notReduced && <>
                  {tool.op === 'img-compress' && it.url && <button className="btn" onClick={() => setPreview(preview === it.id ? undefined : it.id)}>Compare</button>}
                  <button className="btn primary" onClick={() => download(it.result!.blob, it.result!.name)}><Download size={16} /> Download</button></>}
                <button className="icon" disabled={busy} title="Remove" onClick={() => { setItems(l => l.filter(x => x.id !== it.id)); setMerged(undefined) }}><X size={16} /></button>
              </div>
              {preview === it.id && it.url && it.result && <Compare before={it.url} after={it.result.blob} />}
            </motion.div>
          ))}
          {tool.multiple && !busy && <Dropzone compact accept={tool.accept} multiple onFiles={add} label="" />}
        </div>
        <aside className="glass panel stack">
          <h3>Settings</h3>
          {fields.map(f => <label key={f.key}>{f.label}{f.type === 'range' && `: ${opts[f.key]}`}
            {f.type === 'select'
              ? <select value={opts[f.key]} onChange={e => { setOpts({ ...opts, [f.key]: e.target.value }); reset() }}>{f.options!.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              : <input type={f.type} min={f.type === 'range' ? 1 : 0} max={f.type === 'range' ? 100 : undefined} value={opts[f.key]} placeholder={f.placeholder} onChange={e => { setOpts({ ...opts, [f.key]: e.target.value }); reset() }} />}
          </label>)}
          <p className="muted small">{items.length} file(s) · {size(total)}</p>
          <button className="btn primary big" disabled={busy || (tool.op === 'pdf-merge' && items.length < 2)} onClick={start}>{busy ? <><Loader2 className="spin" size={18} /> Working…</> : 'Process'}</button>
          {busy && <button className="btn" onClick={() => abort.current?.abort()}>Cancel</button>}
          {merged && <div className="result"><Check className="accent" />
            <strong>{merged.name}</strong><span className="muted small">{size(merged.original)} in → {size(merged.blob.size)} out. {merged.note}</span>
            <button className="btn primary" onClick={() => download(merged.blob, merged.name)}><Download size={16} /> Download</button></div>}
          {finished.length > 1 && <>
            <p className="small">{size(inTotal)} → <b className="accent">{size(outTotal)}</b></p>
            <button className="btn" onClick={zipAll}>Download all as ZIP</button></>}
          {tool.op === 'img-compress' && !busy && items.filter(i => i.result).length > 1 && <button className="btn" onClick={onePdf}>Download all in one PDF</button>}
          <button className="btn ghost" disabled={busy} onClick={() => { setItems([]); setMerged(undefined); setMessage('') }}>Start over</button>
        </aside>
      </div>}
    </Shell>
  )
}
