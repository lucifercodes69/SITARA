import { useEffect, useState } from 'react'
import JSZip from 'jszip'
import QRCode from 'qrcode'
import { Download } from 'lucide-react'
import type { Tool } from '../tools'
import { Dropzone, Shell } from './Workspace'
import { download, size, logActivity } from '../lib/store'

const local = <p className="muted small">Runs entirely in your browser. Nothing is uploaded.</p>

export function TextTool({ tool }: { tool: Tool }) {
  const [text, setText] = useState('')
  const words = text.trim() ? text.trim().split(/\s+/).length : 0
  const actions: Record<string, [string, (s: string) => string][]> = {
    'case-converter': [['UPPER', s => s.toUpperCase()], ['lower', s => s.toLowerCase()],
      ['Title Case', s => s.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_m, a, b) => a + b.toUpperCase())],
      ['Sentence case', s => s.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (_m, a, b) => a + b.toUpperCase())]],
    dedupe: [['Remove duplicate lines', s => [...new Set(s.split('\n'))].join('\n')]],
    whitespace: [['Clean whitespace', s => s.split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim()]],
  }
  return (
    <Shell tool={tool}>{local}
      <textarea className="glass" value={text} onChange={e => setText(e.target.value)} placeholder="Type or paste text…" />
      <div className="row">
        {actions[tool.id]?.map(([label, fn]) => <button key={label} className="btn primary" onClick={() => setText(fn(text))}>{label}</button>)}
        <button className="btn" disabled={!text} onClick={() => download(new Blob([text], { type: 'text/plain' }), 'text.txt')}><Download size={16} /> Download .txt</button>
      </div>
      <div className="row">{[['Words', words], ['Characters', [...text].length], ['Without spaces', [...text.replace(/\s/g, '')].length], ['Lines', text ? text.split('\n').length : 0], ['Minutes to read', Math.ceil(words / 200)]].map(([l, v]) =>
        <div key={l} className="glass stat"><b>{v}</b><span className="muted small">{l}</span></div>)}</div>
    </Shell>
  )
}

export function ZipCreate({ tool }: { tool: Tool }) {
  const [files, setFiles] = useState<File[]>([])
  const [progress, setProgress] = useState<number>()
  async function make() {
    const zip = new JSZip(), used = new Set<string>()
    for (const f of files) { let n = f.name, i = 2; while (used.has(n)) n = `${i++}-${f.name}`; used.add(n); zip.file(n, f) }
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 9 } }, m => setProgress(m.percent))
    download(blob, 'archive.zip'); setProgress(undefined)
    logActivity({ file: `${files.length} files`, tool: tool.name, status: 'Completed' }, { blob, name: 'archive.zip' })
  }
  return (
    <Shell tool={tool}>{local}
      <Dropzone multiple onFiles={f => setFiles(l => [...l, ...f])} label="Any file type. Very large sets are limited by your device's memory." />
      {files.map((f, i) => <div key={i} className="glass row between"><span>{f.name} <span className="muted small">{size(f.size)}</span></span><button className="btn" onClick={() => setFiles(files.filter((_, j) => j !== i))}>Remove</button></div>)}
      {!!files.length && <button className="btn primary big" disabled={progress != null} onClick={make}>{progress != null ? `Zipping ${progress.toFixed(0)}%` : 'Create ZIP'}</button>}
    </Shell>
  )
}

export function ZipExtract({ tool }: { tool: Tool }) {
  const [entries, setEntries] = useState<JSZip.JSZipObject[]>([])
  const [error, setError] = useState('')
  async function openZip([f]: File[]) {
    if (!f) return
    setError(''); setEntries([])
    try { setEntries(Object.values((await JSZip.loadAsync(f)).files).filter(e => !e.dir)) }
    catch { setError('Could not open this file. It may be damaged, encrypted, or not a ZIP.') }
  }
  return (
    <Shell tool={tool}>{local}
      <Dropzone accept=".zip" onFiles={openZip} label="ZIP only. Password-protected ZIPs are not supported." />
      {error && <p className="glass notice err">{error}</p>}
      {entries.map(e => <div key={e.name} className="glass row between"><span>{e.name}</span>
        <button className="btn" onClick={async () => download(await e.async('blob'), e.name.split('/').pop()!)}>Extract</button></div>)}
    </Shell>
  )
}

export function Qr({ tool }: { tool: Tool }) {
  const [text, setText] = useState('')
  const [png, setPng] = useState('')
  const [error, setError] = useState('')
  const opts = { width: 512, margin: 2 }
  useEffect(() => {
    setError(''); setPng('')
    if (!text) return
    let live = true
    QRCode.toDataURL(text, opts).then(u => live && setPng(u), () => live && setError('That text is too long for a QR code.'))
    return () => { live = false }
  }, [text])
  return (
    <Shell tool={tool}>{local}
      <textarea className="glass short" value={text} onChange={e => setText(e.target.value)} placeholder="Link or text…" />
      {error && <p className="err">{error}</p>}
      {png && <div className="glass panel stack qr"><img src={png} alt="Generated QR code" />
        <div className="row">
          <button className="btn primary" onClick={async () => download(await (await fetch(png)).blob(), 'qr.png')}>PNG</button>
          <button className="btn" onClick={async () => download(new Blob([await QRCode.toString(text, { ...opts, type: 'svg' })], { type: 'image/svg+xml' }), 'qr.svg')}>SVG</button>
        </div></div>}
    </Shell>
  )
}
