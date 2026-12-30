import { useSyncExternalStore } from 'react'

const listeners = new Set<() => void>()
const cache: Record<string, unknown> = {}
const read = <T,>(k: string, d: T): T => {
  if (!(k in cache)) { try { cache[k] = JSON.parse(localStorage.getItem('mt:' + k) ?? 'null') ?? d } catch { cache[k] = d } }
  return cache[k] as T
}
export function write<T>(k: string, d: T, fn: (v: T) => T) {
  cache[k] = fn(read(k, d))
  try { localStorage.setItem('mt:' + k, JSON.stringify(cache[k])) } catch { /* storage unavailable */ }
  listeners.forEach(l => l())
}
export function useStored<T>(k: string, d: T) {
  const v = useSyncExternalStore(l => (listeners.add(l), () => listeners.delete(l)), () => read(k, d))
  return [v, (fn: (v: T) => T) => write(k, d, fn)] as const
}
export const EMPTY: string[] = []
export const DESKTOP = navigator.userAgent.includes('Electron')
// Empty when the server serves the site itself; set by netlify.toml when the site is hosted separately.
export const API: string = import.meta.env.VITE_API_URL ?? ''

export interface Activity { id: string; file: string; tool: string; date: number; status: 'Completed' | 'Failed' }
export const NO_ACTIVITY: Activity[] = []
// Output files live only in memory: they are gone after a reload, and the UI says so.
export const outputs = new Map<string, { blob: Blob; name: string }>()
export function logActivity(a: Omit<Activity, 'id' | 'date'>, out?: { blob: Blob; name: string }) {
  const id = crypto.randomUUID()
  if (out) { outputs.set(id, out); if (outputs.size > 20) outputs.delete(outputs.keys().next().value!) }
  write<Activity[]>('activity', NO_ACTIVITY, list => [{ ...a, id, date: Date.now() }, ...list].slice(0, 30))
}

export const size = (n: number) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`
export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

export interface Result { blob: Blob; name: string; original: number; note: string; notReduced: boolean }
export function processFiles(op: string, files: File[], options: object, onUpload: (p: number) => void, signal: AbortSignal) {
  return new Promise<Result>((resolve, reject) => {
    const x = new XMLHttpRequest(), body = new FormData()
    body.append('options', JSON.stringify(options))
    files.forEach(f => body.append('files', f))
    x.open('POST', `${API}/api/process/${op}`)
    x.responseType = 'blob'
    x.upload.onprogress = e => e.lengthComputable && onUpload(e.loaded / e.total)
    x.onload = async () => {
      const blob = x.response as Blob
      if (x.status !== 200) {
        let msg = `Server error (${x.status}).`
        try { msg = JSON.parse(await blob.text()).error } catch { /* not JSON */ }
        return reject(new Error(msg))
      }
      const h = (n: string) => x.getResponseHeader(n) ?? ''
      resolve({ blob, name: decodeURIComponent(h('X-File-Name')), original: Number(h('X-Original-Size')), note: decodeURIComponent(h('X-Note')), notReduced: h('X-Not-Reduced') === '1' })
    }
    x.onerror = () => reject(new Error('Could not reach the server.'))
    x.onabort = () => reject(new Error('Cancelled.'))
    signal.addEventListener('abort', () => x.abort())
    x.send(body)
  })
}
