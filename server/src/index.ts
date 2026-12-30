import express, { type Request, type Response, type NextFunction } from 'express'
import multer from 'multer'
import { rateLimit } from 'express-rate-limit'
import { mkdtemp, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { imageOp, imagesToPdf } from './images'
import { pdfOp } from './pdf'
import { dataOp } from './data'
import { UserError, type Upload, type Output } from './util'

const app = express()
// Behind a hosting proxy (Render sets TRUST_PROXY=1) so rate limits apply per visitor, not to everyone together.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY))
const MAX_MB = Number(process.env.MAX_FILE_MB ?? 50)
const MAX_TOTAL_MB = Number(process.env.MAX_TOTAL_MB ?? 200)

// Lets a separately hosted front end (ALLOWED_ORIGIN, comma separated) call this server from the browser.
const ORIGINS = (process.env.ALLOWED_ORIGIN ?? '').split(',').map(s => s.trim()).filter(Boolean)
app.use('/api', (req, res, next) => {
  const origin = req.headers.origin
  res.vary('Origin')
  if (origin && ORIGINS.includes(origin)) {
    res.set({
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Expose-Headers': 'X-File-Name, X-Original-Size, X-Note, X-Not-Reduced',
    })
    if (req.method === 'OPTIONS')
      return res.set({ 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' }).status(204).end()
  }
  next()
})

// The desktop app sets APP_TOKEN so that other programs and web pages cannot use the local server.
const APP_TOKEN = process.env.APP_TOKEN
if (APP_TOKEN) app.use('/api', (req, res, next) =>
  req.headers.cookie?.split('; ').includes(`mt_token=${APP_TOKEN}`) ? next() : res.status(403).json({ error: 'Not allowed.' }))
else app.use('/api', rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false }))

// Each request gets its own temp folder, removed when the request ends.
async function workdir(req: Request, res: Response, next: NextFunction) {
  if (Number(req.headers['content-length'] ?? 0) > MAX_TOTAL_MB * 1024 * 1024)
    return res.status(413).json({ error: `Total upload is over ${MAX_TOTAL_MB} MB.` })
  const dir = await mkdtemp(path.join(tmpdir(), 'mt-'))
  res.locals.dir = dir
  res.on('close', () => void rm(dir, { recursive: true, force: true }))
  next()
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, _f, cb) => cb(null, (req.res as Response).locals.dir),
    filename: (_r, _f, cb) => cb(null, `in-${crypto.randomUUID()}`), // never use client names on disk
  }),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 100, fields: 20, fieldSize: 5 * 1024 * 1024 },
})

// Heavy work is limited so a batch can't exhaust the machine.
let active = 0
const waiting: (() => void)[] = []
async function slot<T>(fn: () => Promise<T>) {
  while (active >= 3) await new Promise<void>(r => waiting.push(r))
  active++
  try { return await fn() } finally { active--; waiting.shift()?.() }
}

app.get('/api/health', (_q, res) => res.json({ ok: true, maxFileMb: MAX_MB, maxTotalMb: MAX_TOTAL_MB }))

app.post('/api/process/:op', workdir, upload.array('files'), async (req, res, next) => {
  try {
    const files: Upload[] = ((req.files as Express.Multer.File[]) ?? []).map(f => ({
      path: f.path, size: f.size, name: Buffer.from(f.originalname, 'latin1').toString('utf8'),
    }))
    if (!files.length) throw new UserError('No file received.')
    let opts: Record<string, any> = {}
    try { opts = JSON.parse(req.body.options || '{}') } catch { throw new UserError('Invalid settings.') }
    const op = String(req.params.op)
    const out = path.join(res.locals.dir, 'out')
    await mkdir(out)
    const result: Output = await slot(() =>
      op === 'images-to-pdf' ? imagesToPdf(files, opts)
      : op.startsWith('img-') ? imageOp(op, files[0], opts)
      : op.startsWith('data-') ? dataOp(op, files[0], opts)
      : pdfOp(op, files, opts, out))
    res.set({
      'Content-Type': result.type,
      'X-File-Name': encodeURIComponent(result.name),
      'X-Original-Size': String(files.reduce((s, f) => s + f.size, 0)),
      'X-Note': encodeURIComponent(result.note ?? ''),
      'X-Not-Reduced': result.notReduced ? '1' : '0',
    })
    res.send(result.data)
  } catch (e) { next(e) }
})

const dist = process.env.CLIENT_DIST ?? path.resolve(import.meta.dirname, '../../client/dist')
app.use(express.static(dist))
app.get(/^(?!\/api).*/, (_q, res) => res.sendFile(path.join(dist, 'index.html')))

app.use((err: any, _q: Request, res: Response, _n: NextFunction) => {
  if (err instanceof multer.MulterError)
    return res.status(413).json({ error: err.code === 'LIMIT_FILE_SIZE' ? `A file is over ${MAX_MB} MB.` : err.message })
  if (err instanceof UserError) return res.status(400).json({ error: err.message })
  console.error(err)
  res.status(500).json({ error: 'Processing failed. The file may be damaged or unsupported.' })
})

const port = Number(process.env.PORT ?? 3001)
const server = app.listen(port, process.env.HOST ?? '127.0.0.1')
server.on('listening', () => {
  const actual = (server.address() as { port: number }).port
  console.log(`MultiTools on http://localhost:${actual}`)
  ;(process as any).parentPort?.postMessage({ port: actual })
})
// If the desktop app's preferred port is taken, take any free one.
server.once('error', (e: NodeJS.ErrnoException) => {
  if (e.code === 'EADDRINUSE' && (process as any).parentPort) server.listen(0, '127.0.0.1')
  else throw e
})
