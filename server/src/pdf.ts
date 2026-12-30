import { readFile, writeFile, readdir, stat, open, rename } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import archiver from 'archiver'
import { run, stem, clamp, UserError, type Upload, type Output } from './util'
import { EDIT_OPS } from './pdfedit'

const PDF = 'application/pdf'
// Import the first 256 CSV columns as text, so leading zeros and long IDs survive.
const TEXT_COLUMNS = Array.from({ length: 256 }, (_, i) => `${i + 1}/2`).join('/')

async function assertPdf(f: Upload) {
  const h = await open(f.path)
  const b = Buffer.alloc(1024)
  await h.read(b, 0, 1024, 0); await h.close()
  if (!b.includes('%PDF-')) throw new UserError(`${f.name} is not a PDF.`)
}

const pageCount = async (p: string) => Number((await run('qpdf', ['--show-npages', p], [0, 3])).stdout.trim())

// Accepts "1-3,5,9-7". Returns a validated qpdf page spec.
function ranges(spec: unknown, n: number) {
  const list: number[] = []
  for (const part of String(spec ?? '').split(',').map(s => s.trim()).filter(Boolean)) {
    const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part)
    if (!m) throw new UserError(`Invalid page range "${part}". Use something like 1-3,5.`)
    const a = Number(m[1]), b = Number(m[2] ?? m[1])
    if (a < 1 || b < 1 || a > n || b > n) throw new UserError(`Pages must be between 1 and ${n}.`)
    for (let i = a; ; i += a <= b ? 1 : -1) { list.push(i); if (i === b || list.length > 5000) break }
  }
  if (!list.length) throw new UserError('Enter the page numbers.')
  return list
}

function zip(entries: { path: string; name: string }[]) {
  return new Promise<Buffer>((resolve, reject) => {
    const a = archiver('zip'), chunks: Buffer[] = []
    a.on('data', c => chunks.push(c)).on('end', () => resolve(Buffer.concat(chunks))).on('error', reject)
    for (const e of entries) a.file(e.path, { name: e.name })
    void a.finalize()
  })
}

export async function pdfOp(op: string, files: Upload[], o: Record<string, any>, dir: string): Promise<Output> {
  let f = files[0]
  const out = path.join(dir, 'result.pdf')
  const done = async (suffix: string, note?: string): Promise<Output> =>
    ({ data: await readFile(out), name: `${stem(f.name)}-${suffix}.pdf`, type: PDF, note })

  if (op === 'office-to-pdf') {
    const ext = path.extname(f.name).toLowerCase()
    if (!['.doc', '.docx', '.odt', '.rtf', '.xls', '.xlsx', '.ods', '.ppt', '.pptx', '.odp', '.csv'].includes(ext)) throw new UserError('Unsupported document type.')
    const input = path.join(dir, `doc${ext}`)
    await rename(f.path, input)
    // CSV is read as comma-separated UTF-8.
    await run('libreoffice', [`-env:UserInstallation=${pathToFileURL(path.join(dir, 'profile')).href}`, '--headless', ...(ext === '.csv' ? [`--infilter=CSV:44,34,76,1,${TEXT_COLUMNS}`] : []), '--convert-to', 'pdf', '--outdir', dir, input])
    const data = await readFile(path.join(dir, 'doc.pdf')).catch(() => { throw new UserError('LibreOffice could not convert this document.') })
    return { data, name: `${stem(f.name)}.pdf`, type: PDF, note: 'Layout can differ slightly from Microsoft Office, especially if fonts are missing.' }
  }

  if (op === 'pdf-add-images') {
    const isPdf = (x: Upload) => x.name.toLowerCase().endsWith('.pdf')
    if (files.filter(isPdf).length !== 1) throw new UserError('Add exactly one PDF, plus your images.')
    files = [...files.filter(isPdf), ...files.filter(x => !isPdf(x))]
    await assertPdf(files[0])
  } else for (const file of files) await assertPdf(file)
  f = files[0]

  if (op === 'pdf-merge') {
    if (files.length < 2) throw new UserError('Add at least two PDFs.')
    await run('qpdf', ['--empty', '--pages', ...files.map(x => x.path), '--', out], [0, 3])
    return done('merged')
  }

  if (op === 'pdf-unlock' || op === 'pdf-protect') {
    const pw = String(o.password ?? '')
    if (!pw || /[\r\n]/.test(pw) || pw.length > 100) throw new UserError('Enter a password (up to 100 characters).')
    // Arguments go through a file so the password is not visible in the process list.
    const args = path.join(dir, 'args')
    await writeFile(args, (op === 'pdf-protect'
      ? ['--encrypt', `--user-password=${pw}`, `--owner-password=${pw}`, '--bits=256', '--', f.path, out]
      : [`--password=${pw}`, '--decrypt', f.path, out]).join('\n'), { mode: 0o600 })
    await run('qpdf', [`@${args}`], [0, 3]).catch(() => { throw new UserError(op === 'pdf-unlock' ? 'Wrong password, or the file is damaged.' : 'Could not protect this PDF. It may already be encrypted.') })
    return done(op === 'pdf-unlock' ? 'unlocked' : 'protected')
  }

  const enc = await run('qpdf', ['--is-encrypted', f.path], [0, 2, 3])
  if (enc.code === 0) throw new UserError('This PDF is encrypted. Use Unlock PDF first.')

  if (EDIT_OPS[op]) return EDIT_OPS[op](files, o, dir)

  if (op === 'pdf-compress') {
    const lossless = path.join(dir, 'lossless.pdf')
    await run('qpdf', ['--object-streams=generate', '--recompress-flate', '--compression-level=9', '--remove-unreferenced-resources=yes', f.path, lossless], [0, 3])
    const candidates = [{ p: lossless, label: 'Lossless structure optimization. Images were not changed.' }]
    if (o.mode !== 'lossless') {
      const preset: Record<string, [number, number]> = { max: [72, 1.3], recommended: [130, 0.76], high: [220, 0.4] }
      const [dpi, qf] = o.mode === 'custom' ? [clamp(o.dpi, 36, 600, 130), 0.76] : preset[o.mode] ?? preset.recommended
      const gsOut = path.join(dir, 'gs.pdf')
      const dict = `<< /QFactor ${qf} /Blend 1 /HSamples [2 1 1 2] /VSamples [2 1 1 2] >>`
      await run('gs', ['-dSAFER', '-dBATCH', '-dNOPAUSE', '-dQUIET', '-sDEVICE=pdfwrite', '-dCompatibilityLevel=1.6',
        '-dDetectDuplicateImages=true', '-dCompressFonts=true', '-dSubsetFonts=true',
        '-dDownsampleColorImages=true', '-dDownsampleGrayImages=true', '-dDownsampleMonoImages=true',
        '-dColorImageDownsampleType=/Bicubic', '-dGrayImageDownsampleType=/Bicubic',
        `-dColorImageResolution=${dpi}`, `-dGrayImageResolution=${dpi}`, `-dMonoImageResolution=${Math.max(dpi, 300)}`,
        '-dColorImageDownsampleThreshold=1.0', '-dGrayImageDownsampleThreshold=1.0',
        '-dPassThroughJPEGImages=false', '-dAutoFilterColorImages=false', '-dAutoFilterGrayImages=false',
        '-dColorImageFilter=/DCTEncode', '-dGrayImageFilter=/DCTEncode',
        `-sOutputFile=${gsOut}`, '-c', `<< /ColorImageDict ${dict} /GrayImageDict ${dict} >> setdistillerparams`, '-f', f.path])
      if (await pageCount(gsOut) === await pageCount(f.path))
        candidates.push({ p: gsOut, label: `Images resampled to about ${dpi} DPI and re-encoded. Check forms and links if your PDF has them.` })
    }
    const sized = await Promise.all(candidates.map(async c => ({ ...c, size: (await stat(c.p)).size })))
    const best = sized.sort((a, b) => a.size - b.size)[0]
    if (best.size >= f.size) return { data: await readFile(f.path), name: `${stem(f.name)}.pdf`, type: PDF, notReduced: true, note: 'This PDF could not be made smaller with these settings.' }
    await rename(best.p, out)
    return done('compressed', best.label)
  }

  const n = await pageCount(f.path)
  if (op === 'pdf-split') {
    const every = clamp(o.every, 1, 500, 1)
    if (Math.ceil(n / every) > 500) throw new UserError('That would create more than 500 files. Increase pages per file.')
    await run('qpdf', [`--split-pages=${every}`, f.path, path.join(dir, `${stem(f.name)}-%d.pdf`)], [0, 3])
    const names = (await readdir(dir)).filter(x => x.endsWith('.pdf')).sort()
    return { data: await zip(names.map(name => ({ name, path: path.join(dir, name) }))), name: `${stem(f.name)}-split.zip`, type: 'application/zip', note: `${names.length} file(s) from ${n} page(s).` }
  }
  if (op === 'pdf-extract' || op === 'pdf-delete' || op === 'pdf-reorder') {
    let pages = ranges(o.pages, n)
    if (op === 'pdf-delete') pages = Array.from({ length: n }, (_, i) => i + 1).filter(p => !pages.includes(p))
    if (!pages.length) throw new UserError('You cannot delete every page.')
    if (op === 'pdf-reorder' && (pages.length !== n || new Set(pages).size !== n)) throw new UserError(`List all ${n} pages exactly once in the new order.`)
    await run('qpdf', [f.path, '--pages', '.', pages.join(','), '--', out], [0, 3])
    return done({ 'pdf-extract': 'extracted', 'pdf-delete': 'trimmed', 'pdf-reorder': 'reordered' }[op], `${pages.length} page(s).`)
  }
  if (op === 'pdf-rotate') {
    const angle = ['90', '180', '270'].includes(String(o.angle)) ? o.angle : '90'
    const which = String(o.pages ?? '').trim() ? ranges(o.pages, n).join(',') : '1-z'
    await run('qpdf', [f.path, `--rotate=+${angle}:${which}`, out], [0, 3])
    return done('rotated')
  }
  if (op === 'pdf-to-jpg') {
    if (n > 200) throw new UserError('PDF to JPG is limited to 200 pages.')
    const dpi = clamp(o.dpi, 50, 300, 150)
    await run('gs', ['-dSAFER', '-dBATCH', '-dNOPAUSE', '-dQUIET', '-sDEVICE=jpeg', '-dJPEGQ=90', `-r${dpi}`, '-dTextAlphaBits=4', '-dGraphicsAlphaBits=4', `-sOutputFile=${path.join(dir, 'page-%03d.jpg')}`, f.path])
    const names = (await readdir(dir)).filter(x => x.endsWith('.jpg')).sort()
    if (names.length === 1) return { data: await readFile(path.join(dir, names[0])), name: `${stem(f.name)}.jpg`, type: 'image/jpeg' }
    return { data: await zip(names.map(name => ({ name, path: path.join(dir, name) }))), name: `${stem(f.name)}-pages.zip`, type: 'application/zip', note: `${names.length} pages.` }
  }
  if (op === 'pdf-to-text') {
    const txt = path.join(dir, 'out.txt')
    await run('gs', ['-dSAFER', '-dBATCH', '-dNOPAUSE', '-dQUIET', '-sDEVICE=txtwrite', `-sOutputFile=${txt}`, f.path])
    const data = await readFile(txt)
    if (!data.toString().trim()) throw new UserError('No selectable text found. This looks like a scanned PDF, which needs OCR (not built yet).')
    return { data, name: `${stem(f.name)}.txt`, type: 'text/plain; charset=utf-8' }
  }
  throw new UserError('Unknown operation.')
}
