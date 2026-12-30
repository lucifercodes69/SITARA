import { useEffect, useRef, useState } from 'react'
import { BrowserMultiFormatReader } from '@zxing/browser'
import JsBarcode from 'jsbarcode'
import exifr from 'exifr'
import JSZip from 'jszip'
import { Download, Loader2 } from 'lucide-react'
import type { Tool } from '../tools'
import { Dropzone, Shell } from './Workspace'
import { DESKTOP, download, size, logActivity, processFiles, type Result } from '../lib/store'

const local = <p className="muted small">Runs entirely in your browser. Nothing is uploaded.</p>
const uploaded = <p className="muted small">{DESKTOP ? 'The file is processed on this computer. Nothing is sent over the internet.' : 'The file is uploaded to the processing server and the temporary copy is deleted when the request finishes.'}</p>

function useObjectUrl(file?: File) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!file) return setUrl('')
    const u = URL.createObjectURL(file)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  return url
}

const send = (op: string, file: File, options: object) => processFiles(op, [file], options, () => {}, new AbortController().signal)

/* ---------- Image cropper ---------- */
interface Rect { x: number; y: number; w: number; h: number } // fractions of the image, 0..1
export function Cropper({ tool }: { tool: Tool }) {
  const [file, setFile] = useState<File>()
  const url = useObjectUrl(file)
  const [natural, setNatural] = useState({ w: 0, h: 0 })
  const [rect, setRect] = useState<Rect>({ x: .1, y: .1, w: .8, h: .8 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [out, setOut] = useState<Result>()
  const start = useRef<[number, number]>(null)

  const point = (e: React.PointerEvent): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect()
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]
  }
  const px = { left: Math.round(rect.x * natural.w), top: Math.round(rect.y * natural.h), width: Math.max(1, Math.round(rect.w * natural.w)), height: Math.max(1, Math.round(rect.h * natural.h)) }

  async function crop() {
    setBusy(true); setError(''); setOut(undefined)
    try {
      const r = await send('img-crop', file!, px)
      setOut(r)
      logActivity({ file: file!.name, tool: tool.name, status: 'Completed' }, { blob: r.blob, name: r.name })
    } catch (e: any) { setError(e.message) }
    setBusy(false)
  }

  return (
    <Shell tool={tool}>{uploaded}
      {!file ? <Dropzone accept=".jpg,.jpeg,.png,.webp,.avif,.gif,.bmp" onFiles={f => { setFile(f[0]); setOut(undefined) }} label="JPG, PNG, WebP, AVIF, GIF, BMP" /> : <>
        <p className="muted small">Drag on the picture to select the area to keep.</p>
        <div className="glass panel cropwrap">
          <div className="cropper"
            onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); start.current = point(e) }}
            onPointerMove={e => {
              if (!start.current) return
              const [x, y] = point(e), [sx, sy] = start.current
              if (Math.abs(x - sx) > .01 && Math.abs(y - sy) > .01) { setRect({ x: Math.min(x, sx), y: Math.min(y, sy), w: Math.abs(x - sx), h: Math.abs(y - sy) }); setOut(undefined) }
            }}
            onPointerUp={() => { start.current = null }}>
            <img src={url} alt="To crop" draggable={false} onLoad={e => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
            <div className="selection" style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` }} />
          </div>
        </div>
        <div className="row">
          <span className="muted small">Selection: {px.width} × {px.height} px</span>
          <button className="btn primary" disabled={busy || !natural.w} onClick={crop}>{busy && <Loader2 className="spin" size={16} />} Crop</button>
          {out && <button className="btn primary" onClick={() => download(out.blob, out.name)}><Download size={16} /> Download ({size(out.blob.size)})</button>}
          <button className="btn ghost" onClick={() => { setFile(undefined); setOut(undefined); setNatural({ w: 0, h: 0 }) }}>Another image</button>
        </div>
      </>}
      {error && <p className="glass notice err">{error}</p>}
    </Shell>
  )
}

/* ---------- Image metadata viewer ---------- */
export function ImageMeta({ tool }: { tool: Tool }) {
  const [file, setFile] = useState<File>()
  const url = useObjectUrl(file)
  const [rows, setRows] = useState<[string, string][]>()
  const [dims, setDims] = useState('')
  async function read(f?: File) {
    if (!f) return
    setFile(f); setRows(undefined); setDims('')
    const data = await exifr.parse(f, { tiff: true, exif: true, gps: true, xmp: true, iptc: true }).catch(() => undefined)
    setRows(Object.entries(data ?? {}).map(([k, v]) => [k, v instanceof Date ? v.toLocaleString() : ArrayBuffer.isView(v) ? '(binary data)' : typeof v === 'object' ? JSON.stringify(v) : String(v)]))
  }
  const hasGps = rows?.some(([k]) => k === 'latitude')
  return (
    <Shell tool={tool}>{local}
      <Dropzone accept=".jpg,.jpeg,.png,.tif,.tiff,.heic,.avif" onFiles={f => read(f[0])} label="JPG, PNG, TIFF, HEIC, AVIF" />
      {file && <div className="glass row"><img className="meta-thumb" src={url} alt="" onLoad={e => setDims(`${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight} px`)} />
        <div className="stack"><strong>{file.name}</strong><span className="muted small">{size(file.size)} {dims && `· ${dims}`}</span></div></div>}
      {hasGps && <p className="glass notice err">This photo contains GPS location. Use “Remove Image Metadata” before sharing it.</p>}
      {rows && (rows.length ? <div className="glass table"><table><tbody>{rows.map(([k, v]) => <tr key={k}><td className="muted">{k}</td><td>{v.slice(0, 300)}</td></tr>)}</tbody></table></div>
        : <p className="glass notice muted">No metadata found in this image.</p>)}
    </Shell>
  )
}

/* ---------- QR and barcode reader ---------- */
async function decode(file: File) {
  const bitmap = await createImageBitmap(file)
  const reader = new BrowserMultiFormatReader()
  const canvas = document.createElement('canvas')
  // Big photos often decode better when scaled down, so try several sizes.
  for (const max of [Infinity, 1600, 1000, 600]) {
    const s = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.round(bitmap.width * s); canvas.height = Math.round(bitmap.height * s)
    const g = canvas.getContext('2d')!
    g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height)
    g.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    try { const r = reader.decodeFromCanvas(canvas); return { text: r.getText(), format: r.getBarcodeFormat() } } catch { /* try next size */ }
  }
  return null
}
const FORMAT_NAMES = ['Aztec', 'Codabar', 'Code 39', 'Code 93', 'Code 128', 'Data Matrix', 'EAN-8', 'EAN-13', 'ITF', 'MaxiCode', 'PDF417', 'QR Code', 'RSS 14', 'RSS Expanded', 'UPC-A', 'UPC-E']

export function CodeReader({ tool }: { tool: Tool }) {
  const [state, setState] = useState<{ busy?: boolean; text?: string; format?: number; error?: string }>({})
  async function read(f?: File) {
    if (!f) return
    setState({ busy: true })
    try {
      const r = await decode(f)
      setState(r ? r : { error: 'No code found. Use a sharp, well-lit picture where the whole code is visible.' })
    } catch { setState({ error: 'Could not open this image.' }) }
  }
  const link = state.text && /^https?:\/\//i.test(state.text)
  return (
    <Shell tool={tool}>{local}
      <Dropzone accept=".jpg,.jpeg,.png,.webp,.gif,.bmp,.avif" onFiles={f => read(f[0])} label="A photo or screenshot of the code" />
      {state.busy && <p className="glass notice"><Loader2 className="spin" /></p>}
      {state.error && <p className="glass notice err">{state.error}</p>}
      {state.text != null && <div className="glass panel stack">
        <span className="badge">{FORMAT_NAMES[state.format!] ?? 'Code'}</span>
        <p style={{ overflowWrap: 'anywhere' }}>{state.text}</p>
        <div className="row">
          <button className="btn primary" onClick={() => navigator.clipboard?.writeText(state.text!)}>Copy</button>
          {link && <a className="btn" href={state.text} target="_blank" rel="noopener noreferrer">Open link (check it first)</a>}
        </div>
      </div>}
    </Shell>
  )
}

/* ---------- Barcode generator ---------- */
export function BarcodeMaker({ tool }: { tool: Tool }) {
  const [text, setText] = useState('')
  const [format, setFormat] = useState('CODE128')
  const [error, setError] = useState('')
  const svg = useRef<SVGSVGElement>(null)
  useEffect(() => {
    setError('')
    svg.current!.replaceChildren()
    svg.current!.removeAttribute('width')
    if (!text) return
    try {
      JsBarcode(svg.current!, text, { format, margin: 16, height: 90, background: '#ffffff', lineColor: '#000000',
        valid: ok => { if (!ok) setError(format === 'EAN13' ? 'EAN-13 needs 12 digits (the 13th is added) or 13 digits with a correct check digit.' : 'These characters cannot be encoded.') } })
    } catch { setError('These characters cannot be encoded.') }
  }, [text, format])
  const svgBlob = () => new Blob([new XMLSerializer().serializeToString(svg.current!)], { type: 'image/svg+xml' })
  function png() {
    const img = new Image(), url = URL.createObjectURL(svgBlob())
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = img.width * 3; c.height = img.height * 3
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      c.toBlob(b => b && download(b, 'barcode.png')); URL.revokeObjectURL(url)
    }
    img.src = url
  }
  const ready = !!text && !error
  return (
    <Shell tool={tool}>{local}
      <div className="glass panel stack">
        <label>Type<select value={format} onChange={e => setFormat(e.target.value)}><option value="CODE128">Code 128</option><option value="EAN13">EAN-13</option></select></label>
        <label>Value<input type="text" value={text} maxLength={80} onChange={e => setText(e.target.value)} placeholder={format === 'EAN13' ? '12 or 13 digits' : 'Text or numbers'} /></label>
        {error && <p className="err small">{error}</p>}
        <div className="barcode" style={{ display: ready ? undefined : 'none' }}><svg ref={svg} /></div>
        {ready && <div className="row"><button className="btn primary" onClick={png}>PNG</button><button className="btn" onClick={() => download(svgBlob(), 'barcode.svg')}>SVG</button></div>}
      </div>
    </Shell>
  )
}

/* ---------- Split large files ---------- */
export function FileSplitter({ tool }: { tool: Tool }) {
  const [file, setFile] = useState<File>()
  const [mb, setMb] = useState('10')
  const [busy, setBusy] = useState(false)
  const bytes = Math.floor(Number(mb) * 1048576)
  const count = file && bytes > 0 ? Math.ceil(file.size / bytes) : 0
  const name = (i: number) => `${file!.name}.${String(i + 1).padStart(3, '0')}`
  const part = (i: number) => file!.slice(i * bytes, (i + 1) * bytes)
  async function all() {
    setBusy(true)
    const zip = new JSZip()
    for (let i = 0; i < count; i++) zip.file(name(i), part(i))
    download(await zip.generateAsync({ type: 'blob' }), `${file!.name}-parts.zip`)
    setBusy(false)
  }
  return (
    <Shell tool={tool}>{local}
      <Dropzone onFiles={f => setFile(f[0])} label="Any file. Very large files are limited by your device's memory." />
      {file && <div className="glass panel stack">
        <strong style={{ overflowWrap: 'anywhere' }}>{file.name} <span className="muted small">{size(file.size)}</span></strong>
        <label>Size of each part (MB)<input type="number" min="0.1" step="any" value={mb} onChange={e => setMb(e.target.value)} /></label>
        {count > 200 ? <p className="err small">That makes more than 200 parts. Use a bigger part size.</p> : count > 0 && <>
          <p className="small">{count} part(s)</p>
          <button className="btn primary" disabled={busy} onClick={all}>{busy ? 'Preparing…' : 'Download all as ZIP'}</button>
          <div className="row">{Array.from({ length: count }, (_, i) => <button key={i} className="btn" onClick={() => download(part(i), name(i))}>{name(i).split('.').pop()}</button>)}</div>
          <p className="muted small">To join them again, on Windows: <code>copy /b "{file.name}.001"+"{file.name}.002" "{file.name}"</code> (list every part in order). On Mac or Linux: <code>cat "{file.name}".* &gt; "{file.name}"</code></p>
        </>}
      </div>}
    </Shell>
  )
}

/* ---------- PDF metadata editor and form filler ---------- */
interface Field { name: string; type: string; value: string | boolean; options?: string[]; multiline?: boolean }
interface Info { pages: number; fields: Field[]; meta: Record<string, string>; creator: string; producer: string; created: string; modified: string }

export function PdfInspector({ tool }: { tool: Tool }) {
  const forms = tool.id === 'pdf-fill'
  const [file, setFile] = useState<File>()
  const [info, setInfo] = useState<Info>()
  const [meta, setMeta] = useState<Record<string, string>>({})
  const [values, setValues] = useState<Record<string, string | boolean>>({})
  const [flatten, setFlatten] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [out, setOut] = useState<Result>()

  async function open(f?: File) {
    if (!f) return
    setFile(f); setInfo(undefined); setOut(undefined); setError(''); setBusy(true)
    try {
      const data: Info = JSON.parse(await (await send('pdf-info', f, {})).blob.text())
      setInfo(data); setMeta(data.meta); setValues(Object.fromEntries(data.fields.map(x => [x.name, x.value])))
    } catch (e: any) { setError(e.message) }
    setBusy(false)
  }
  async function save(options: object) {
    setBusy(true); setError(''); setOut(undefined)
    try {
      const r = await send(tool.id, file!, options)
      setOut(r)
      logActivity({ file: file!.name, tool: tool.name, status: 'Completed' }, { blob: r.blob, name: r.name })
    } catch (e: any) { setError(e.message) }
    setBusy(false)
  }
  const set = (name: string, v: string | boolean) => { setValues(x => ({ ...x, [name]: v })); setOut(undefined) }

  return (
    <Shell tool={tool}>{uploaded}
      <Dropzone accept=".pdf" onFiles={f => open(f[0])} label={`PDF up to ${DESKTOP ? 500 : 50} MB`} />
      {busy && <p className="glass notice"><Loader2 className="spin" /></p>}
      {error && <p className="glass notice err">{error}</p>}
      {info && <div className="glass panel stack">
        <strong style={{ overflowWrap: 'anywhere' }}>{file!.name} <span className="muted small">{info.pages} page(s)</span></strong>
        {forms ? <>
          {!info.fields.length && <p className="muted">This PDF has no fillable form fields.</p>}
          {info.fields.map(f => f.type === 'checkbox'
            ? <label key={f.name} className="check"><input type="checkbox" checked={!!values[f.name]} onChange={e => set(f.name, e.target.checked)} />{f.name}</label>
            : <label key={f.name}>{f.name}
              {f.options ? <select value={String(values[f.name])} onChange={e => set(f.name, e.target.value)}><option value="">—</option>{f.options.map(o => <option key={o}>{o}</option>)}</select>
                : f.multiline ? <textarea className="glass short" value={String(values[f.name])} onChange={e => set(f.name, e.target.value)} />
                  : <input type="text" value={String(values[f.name])} onChange={e => set(f.name, e.target.value)} />}
            </label>)}
          {!!info.fields.length && <>
            <label className="check"><input type="checkbox" checked={flatten} onChange={e => setFlatten(e.target.checked)} />Lock the answers (flatten)</label>
            <button className="btn primary" disabled={busy} onClick={() => save({ values, flatten })}>Fill form</button></>}
        </> : <>
          {['title', 'author', 'subject', 'keywords'].map(k => <label key={k} style={{ textTransform: 'capitalize' }}>{k}<input type="text" value={meta[k] ?? ''} onChange={e => { setMeta({ ...meta, [k]: e.target.value }); setOut(undefined) }} /></label>)}
          <p className="muted small">Creator: {info.creator || '—'} · Producer: {info.producer || '—'}<br />Created: {info.created.slice(0, 10) || '—'} · Modified: {info.modified.slice(0, 10) || '—'}</p>
          <div className="row">
            <button className="btn primary" disabled={busy} onClick={() => save({ meta })}>Save changes</button>
            <button className="btn" disabled={busy} onClick={() => save({ clear: true })}>Remove all metadata</button>
          </div>
        </>}
        {out && <button className="btn primary big" onClick={() => download(out.blob, out.name)}><Download size={16} /> Download {out.name}</button>}
      </div>}
    </Shell>
  )
}
