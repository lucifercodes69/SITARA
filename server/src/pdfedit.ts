import { readFile, writeFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import sharp from 'sharp'
import ExcelJS from 'exceljs'
import {
  PDFDocument, PDFName, PDFDict, StandardFonts, rgb, degrees, BlendMode, LineCapStyle, type PDFPage,
  PDFTextField, PDFCheckBox, PDFDropdown, PDFOptionList, PDFRadioGroup,
} from 'pdf-lib'
import { run, stem, clamp, UserError, type Upload, type Output } from './util'

const PDF = 'application/pdf'
const MM = 72 / 25.4

async function open(file: Upload) {
  return PDFDocument.load(await readFile(file.path), { updateMetadata: false })
    .catch(() => { throw new UserError(`${file.name} could not be read. It may be damaged.`) })
}

/** Lets us work in "what the reader sees" coordinates, even on rotated or cropped pages. */
function view(page: PDFPage) {
  const b = page.getCropBox()
  const r = ((page.getRotation().angle % 360) + 360) % 360
  const [W, H] = r % 180 ? [b.height, b.width] : [b.width, b.height]
  const at = (vx: number, vy: number) => {
    const [px, py] = r === 90 ? [b.width - vy, vx] : r === 180 ? [b.width - vx, b.height - vy] : r === 270 ? [vy, b.height - vx] : [vx, vy]
    return { x: b.x + px, y: b.y + py }
  }
  return { W, H, r, at }
}

function latin<T>(fn: () => T): T {
  try { return fn() } catch (e: any) {
    if (String(e?.message).includes('cannot encode')) throw new UserError('Only English and other Latin characters are supported here. Hindi and similar scripts cannot be written yet.')
    throw e
  }
}

const result = async (pdf: PDFDocument, f: Upload, suffix: string, note?: string): Promise<Output> =>
  ({ data: Buffer.from(await pdf.save()), name: `${stem(f.name)}-${suffix}.pdf`, type: PDF, note })

async function pageNumbers(f: Upload, o: Record<string, any>) {
  const pdf = await open(f)
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const pages = pdf.getPages()
  const size = clamp(o.size, 6, 72, 11), start = clamp(o.start, 0, 100000, 1)
  const [vert, horiz] = String(o.position || 'bottom-center').split('-')
  pages.forEach((page, i) => {
    const v = view(page)
    const n = start + i
    const label = o.style === 'of' ? `${n} of ${start + pages.length - 1}` : o.style === 'page' ? `Page ${n}` : String(n)
    const w = font.widthOfTextAtSize(label, size), m = 28
    const vx = horiz === 'left' ? m : horiz === 'right' ? v.W - w - m : (v.W - w) / 2
    const vy = vert === 'top' ? v.H - m - size : m
    page.drawText(label, { ...v.at(vx, vy), size, font, color: rgb(.1, .1, .1), rotate: degrees(v.r) })
  })
  return result(pdf, f, 'numbered', `${pages.length} page(s) numbered.`)
}

async function watermark(f: Upload, o: Record<string, any>) {
  const text = String(o.text ?? '').trim()
  if (!text) throw new UserError('Enter the watermark text.')
  if (text.length > 100) throw new UserError('Watermark text is limited to 100 characters.')
  const pdf = await open(f)
  const font = await pdf.embedFont(StandardFonts.HelveticaBold)
  const angle = clamp(o.angle, -90, 90, 45), opacity = clamp(o.opacity, 1, 100, 25) / 100
  const colors: Record<string, [number, number, number]> = { gray: [.45, .45, .45], red: [.8, .1, .1], blue: [.1, .3, .8], black: [0, 0, 0] }
  const [r, g, b] = colors[o.color] ?? colors.gray
  latin(() => {
    for (const page of pdf.getPages()) {
      const v = view(page)
      const diag = Math.hypot(v.W, v.H)
      const size = o.size ? clamp(o.size, 6, 300, 48) : Math.min(120, (diag * .6) / font.widthOfTextAtSize(text, 1))
      const w = font.widthOfTextAtSize(text, size), t = angle * Math.PI / 180
      const vx = v.W / 2 - (w / 2) * Math.cos(t) + size * .35 * Math.sin(t)
      const vy = v.H / 2 - (w / 2) * Math.sin(t) - size * .35 * Math.cos(t)
      page.drawText(text, { ...v.at(vx, vy), size, font, color: rgb(r, g, b), opacity, rotate: degrees(v.r + angle) })
    }
  })
  return result(pdf, f, 'watermarked')
}

async function crop(f: Upload, o: Record<string, any>) {
  const pdf = await open(f)
  const [t, r, b, l] = ['top', 'right', 'bottom', 'left'].map(k => clamp(o[k], 0, 500, 0) * MM)
  if (!(t || r || b || l)) throw new UserError('Enter how much to crop from at least one side.')
  for (const page of pdf.getPages()) {
    const v = view(page)
    if (l + r >= v.W - 10 || t + b >= v.H - 10) throw new UserError('The crop is larger than the page.')
    const p = v.at(l, b), q = v.at(v.W - r, v.H - t)
    page.setCropBox(Math.min(p.x, q.x), Math.min(p.y, q.y), Math.abs(q.x - p.x), Math.abs(q.y - p.y))
  }
  return result(pdf, f, 'cropped', 'Cropping hides the margins. The hidden content is still inside the file.')
}

async function addImages(files: Upload[], o: Record<string, any>) {
  const [f, ...images] = files
  if (!images.length) throw new UserError('Add one PDF and at least one image.')
  const pdf = await open(f)
  const count = pdf.getPageCount()
  const page = clamp(o.page, 1, count, 1)
  const scale = clamp(o.width, 2, 100, 30) / 100
  const [vert, horiz] = String(o.position || 'bottom-right').split('-')
  let used = 0
  for (const file of images) {
    const png = await sharp(file.path).rotate().png().toBuffer().catch(() => { throw new UserError(`${file.name} is not a supported image (use JPG, PNG or WebP).`) })
    const meta = await sharp(png).metadata()
    const embedded = await pdf.embedPng(png)
    const target = pdf.getPage(page - 1), v = view(target)
    let w = v.W * scale, h = w * meta.height! / meta.width!
    if (h > v.H - 40) { h = v.H - 40; w = h * meta.width! / meta.height! }
    const m = 20, shift = used++ * (h + 8)
    const vx = horiz === 'left' ? m : horiz === 'right' ? v.W - w - m : (v.W - w) / 2
    const vy = vert === 'top' ? v.H - h - m - shift : vert === 'middle' ? (v.H - h) / 2 - shift : m + shift
    target.drawImage(embedded, { ...v.at(vx, vy), width: w, height: h, rotate: degrees(v.r) })
  }
  return result(pdf, f, 'with-images', `${images.length} image(s) added to page ${page}.`)
}

const fieldType = (x: unknown) =>
  x instanceof PDFTextField ? 'text' : x instanceof PDFCheckBox ? 'checkbox' : x instanceof PDFDropdown ? 'dropdown'
  : x instanceof PDFRadioGroup ? 'radio' : x instanceof PDFOptionList ? 'list' : ''

async function info(f: Upload): Promise<Output> {
  const pdf = await open(f)
  const fields = pdf.getForm().getFields().flatMap((field: any) => {
    const type = fieldType(field)
    if (!type || field.isReadOnly()) return []
    const value = type === 'checkbox' ? field.isChecked() : type === 'text' ? field.getText() ?? ''
      : type === 'radio' ? field.getSelected() ?? '' : field.getSelected()[0] ?? ''
    return [{ name: field.getName(), type, value, options: type === 'dropdown' || type === 'radio' || type === 'list' ? field.getOptions() : undefined,
      multiline: type === 'text' ? field.isMultiline() : undefined }]
  })
  const body = {
    pages: pdf.getPageCount(), fields,
    meta: { title: pdf.getTitle() ?? '', author: pdf.getAuthor() ?? '', subject: pdf.getSubject() ?? '', keywords: pdf.getKeywords() ?? '' },
    creator: pdf.getCreator() ?? '', producer: pdf.getProducer() ?? '',
    created: pdf.getCreationDate()?.toISOString() ?? '', modified: pdf.getModificationDate()?.toISOString() ?? '',
  }
  return { data: Buffer.from(JSON.stringify(body)), name: 'info.json', type: 'application/json' }
}

async function metadata(f: Upload, o: Record<string, any>) {
  const pdf = await open(f)
  // The XMP copy of the metadata would keep showing the old values, so it is removed.
  const xmp = pdf.catalog.get(PDFName.of('Metadata'))
  if (xmp) { pdf.catalog.delete(PDFName.of('Metadata')); pdf.context.delete(xmp as any) }
  if (o.clear) {
    const dict = pdf.context.lookupMaybe(pdf.context.trailerInfo.Info, PDFDict)
    dict?.keys().forEach(k => dict.delete(k))
    return result(pdf, f, 'no-metadata', 'Metadata removed.')
  }
  const m = o.meta ?? {}, s = (v: unknown) => String(v ?? '').slice(0, 1000)
  pdf.setTitle(s(m.title)); pdf.setAuthor(s(m.author)); pdf.setSubject(s(m.subject)); pdf.setKeywords(s(m.keywords) ? [s(m.keywords)] : [])
  pdf.setModificationDate(new Date())
  return result(pdf, f, 'metadata')
}

async function fill(f: Upload, o: Record<string, any>) {
  const pdf = await open(f)
  const form = pdf.getForm()
  const values: Record<string, any> = o.values ?? {}
  if (!form.getFields().length) throw new UserError('This PDF has no fillable form fields.')
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  latin(() => {
    for (const field of form.getFields() as any[]) {
      const name = field.getName(), type = fieldType(field)
      if (!(name in values) || !type || field.isReadOnly()) continue
      const v = values[name]
      if (type === 'checkbox') v ? field.check() : field.uncheck()
      else if (type === 'text') {
        const max = field.getMaxLength()
        field.setText(String(v).slice(0, max ?? 10000) || undefined)
      } else if (v) field.select(String(v))
    }
    form.updateFieldAppearances(font)
    if (o.flatten) form.flatten()
  })
  return result(pdf, f, 'filled', o.flatten ? 'Fields are now part of the page and no longer editable.' : undefined)
}

async function ocr(f: Upload, o: Record<string, any>, dir: string) {
  const lang = ['eng', 'hin', 'eng+hin'].includes(o.lang) ? o.lang : 'eng'
  const pages = Number((await run('qpdf', ['--show-npages', f.path], [0, 3])).stdout.trim())
  const limit = Number(process.env.OCR_MAX_PAGES ?? 20)
  if (pages > limit) throw new UserError(`OCR is limited to ${limit} pages. Split the PDF first.`)
  await run('gs', ['-dSAFER', '-dBATCH', '-dNOPAUSE', '-dQUIET', '-sDEVICE=jpeg', '-dJPEGQ=80', '-r200', `-sOutputFile=${path.join(dir, 'ocr-%03d.jpg')}`, f.path])
  const images = (await readdir(dir)).filter(x => x.startsWith('ocr-') && x.endsWith('.jpg')).sort()
  const parts: string[] = [], texts: string[] = []
  for (const image of images) {
    const base = path.join(dir, image.replace('.jpg', ''))
    await run('tesseract', [path.join(dir, image), base, '-l', lang, '--dpi', '200', 'pdf', 'txt'])
    parts.push(`${base}.pdf`); texts.push(await readFile(`${base}.txt`, 'utf8'))
  }
  if (o.output === 'txt') return { data: Buffer.from(texts.join('\n')), name: `${stem(f.name)}-ocr.txt`, type: 'text/plain; charset=utf-8', note: 'Check the text: OCR makes mistakes.' }
  const out = path.join(dir, 'result.pdf')
  await run('qpdf', ['--empty', '--pages', ...parts, '--', out], [0, 3])
  return { data: await readFile(out), name: `${stem(f.name)}-searchable.pdf`, type: PDF, note: 'Pages are now images with a searchable text layer. Check important text: OCR makes mistakes.' }
}

async function toOffice(f: Upload, kind: 'docx' | 'pptx', dir: string): Promise<Output> {
  const input = path.join(dir, 'doc.pdf')
  await writeFile(input, await readFile(f.path))
  const [infilter, target, type] = kind === 'docx'
    ? ['writer_pdf_import', 'docx:MS Word 2007 XML', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
    : ['impress_pdf_import', 'pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation']
  await run('libreoffice', [`-env:UserInstallation=${pathToFileURL(path.join(dir, 'profile')).href}`, '--headless', `--infilter=${infilter}`, '--convert-to', target, '--outdir', dir, input])
  const data = await readFile(path.join(dir, `doc.${kind}`)).catch(() => { throw new UserError('This PDF could not be converted.') })
  return { data, name: `${stem(f.name)}.${kind}`, type, note: 'Layout is approximate, and text may sit in separate boxes. Scanned pages stay as pictures.' }
}

async function toExcel(f: Upload): Promise<Output> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await getDocument({ data: new Uint8Array(await readFile(f.path)), verbosity: 0 }).promise
  if (doc.numPages > 100) throw new UserError('PDF to Excel is limited to 100 pages.')
  const book = new ExcelJS.Workbook()
  let found = 0
  for (let p = 1; p <= doc.numPages; p++) {
    const content = await (await doc.getPage(p)).getTextContent()
    const items = content.items.flatMap((i: any) => i.str?.trim() ? [{ s: i.str as string, x: i.transform[4] as number, y: i.transform[5] as number, w: i.width as number, h: (i.height || 10) as number }] : [])
    items.sort((a, b) => b.y - a.y || a.x - b.x)
    const rows: (typeof items)[] = []
    for (const item of items) {
      const row = rows.at(-1)
      if (row && Math.abs(row[0].y - item.y) <= 3) row.push(item); else rows.push([item])
    }
    // Words that are close together form one cell.
    const cells = rows.map(row => row.sort((a, b) => a.x - b.x).reduce<{ s: string; x: number; end: number }[]>((out, i) => {
      const last = out.at(-1)
      if (last && i.x - last.end < i.h * .9) { last.s += (i.x - last.end > i.h * .15 ? ' ' : '') + i.s; last.end = i.x + i.w }
      else out.push({ s: i.s, x: i.x, end: i.x + i.w })
      return out
    }, []))
    const columns: number[] = []
    for (const x of cells.flat().map(c => c.x).sort((a, b) => a - b)) if (!columns.length || x - columns.at(-1)! > 14) columns.push(x)
    const sheet = book.addWorksheet(`Page ${p}`)
    for (const row of cells) {
      const values: (string | number)[] = []
      for (const c of row) {
        let col = columns.findLastIndex(x => x <= c.x + 1)
        while (values[col] !== undefined) col++
        const s = c.s.trim()
        const numeric = /^-?(0|[1-9]\d*|[1-9]\d{0,2}(,\d{2,3})+)(\.\d+)?$/.test(s) && s.replace(/\D/g, '').length <= 15
        values[col] = numeric ? Number(s.replaceAll(',', '')) : s
        found++
      }
      sheet.addRow(Array.from(values, v => v ?? null))
    }
    sheet.columns.forEach(c => { c.width = 18 })
  }
  await doc.loadingTask.destroy()
  if (!found) throw new UserError('No selectable text found. Run OCR PDF first for scanned files.')
  return { data: Buffer.from(await book.xlsx.writeBuffer()), name: `${stem(f.name)}.xlsx`, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', note: 'Works best with simple tables. Check the columns.' }
}

/** Draws highlights, notes and shapes. Points arrive measured from the top-left of the page as shown. */
async function annotate(f: Upload, o: Record<string, any>) {
  const marks: any[] = Array.isArray(o.marks) ? o.marks : []
  if (!marks.length) throw new UserError('Add at least one mark first.')
  if (marks.length > 1000 || marks.reduce((n, m) => n + (m?.points?.length ?? 0), 0) > 50_000) throw new UserError('Too many marks. Save in smaller batches.')
  const pdf = await open(f)
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  latin(() => {
    for (const m of marks) {
      const page = pdf.getPage(Math.round(clamp(m?.page, 1, pdf.getPageCount(), 1)) - 1)
      const v = view(page)
      const points = (Array.isArray(m?.points) ? m.points : []).map((p: unknown[]) => v.at(clamp(p?.[0], 0, v.W, 0), v.H - clamp(p?.[1], 0, v.H, 0)))
      if (!points.length) continue
      const hex = /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : '#ef4444'
      const color = rgb(...[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number])
      const size = clamp(m.size, 1, 96, 3)
      const line = (start: { x: number; y: number }, end: { x: number; y: number }) => page.drawLine({ start, end, thickness: size, color, lineCap: LineCapStyle.Round })
      const [a, b = a] = points
      const box = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }
      if (m.kind === 'text') page.drawText(String(m.text ?? '').slice(0, 200), { ...a, size, font, color, rotate: degrees(v.r) })
      else if (m.kind === 'highlight') page.drawRectangle({ ...box, color, opacity: .4, blendMode: BlendMode.Multiply })
      else if (m.kind === 'box') page.drawRectangle({ ...box, borderColor: color, borderWidth: size })
      else if (m.kind === 'pen') for (let i = 1; i < points.length; i++) line(points[i - 1], points[i])
      else if (m.kind === 'line' || m.kind === 'arrow') {
        line(a, b)
        if (m.kind === 'arrow') {
          const t = Math.atan2(b.y - a.y, b.x - a.x), head = 6 + size * 2
          for (const d of [.45, -.45]) line(b, { x: b.x - head * Math.cos(t + d), y: b.y - head * Math.sin(t + d) })
        }
      }
    }
  })
  return result(pdf, f, 'annotated', `${marks.length} mark(s) added.`)
}

export const EDIT_OPS: Record<string, (files: Upload[], o: Record<string, any>, dir: string) => Promise<Output>> = {
  'pdf-annotate': ([f], o) => annotate(f, o),
  'pdf-numbers': ([f], o) => pageNumbers(f, o),
  'pdf-watermark': ([f], o) => watermark(f, o),
  'pdf-crop': ([f], o) => crop(f, o),
  'pdf-add-images': addImages,
  'pdf-info': ([f]) => info(f),
  'pdf-metadata': ([f], o) => metadata(f, o),
  'pdf-fill': ([f], o) => fill(f, o),
  'pdf-ocr': ([f], o, dir) => ocr(f, o, dir),
  'pdf-to-word': ([f], _o, dir) => toOffice(f, 'docx', dir),
  'pdf-to-ppt': ([f], _o, dir) => toOffice(f, 'pptx', dir),
  'pdf-to-excel': ([f]) => toExcel(f),
}
