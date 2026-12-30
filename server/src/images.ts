import sharp, { type Sharp } from 'sharp'
import bmp from 'bmp-js'
import { readFile } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import { UserError, stem, clamp, type Upload, type Output } from './util'

const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', bmp: 'image/bmp' }
const PRESET: Record<string, Record<string, number>> = {
  max: { jpg: 55, webp: 50, avif: 40, png: 60, gif: 60 },
  balanced: { jpg: 75, webp: 75, avif: 55, png: 80, gif: 80 },
  best: { jpg: 90, webp: 90, avif: 72, png: 95, gif: 95 },
}

async function load(file: Upload) {
  const raw = await readFile(file.path)
  // libvips has no BMP decoder, so BMP goes through bmp-js.
  if (raw.subarray(0, 2).toString() === 'BM') {
    if (raw.length < 26 || Math.abs(raw.readInt32LE(18) * raw.readInt32LE(22)) > 40_000_000) throw new UserError('BMP is damaged or too large.')
    const b = bmp.decode(raw)
    const rgb = Buffer.alloc(b.width * b.height * 3)
    for (let i = 0, j = 0; j < rgb.length; i += 4, j += 3) { rgb[j] = b.data[i + 3]; rgb[j + 1] = b.data[i + 2]; rgb[j + 2] = b.data[i + 1] }
    const data = await sharp(rgb, { raw: { width: b.width, height: b.height, channels: 3 } }).png().toBuffer()
    return { raw, data, format: 'bmp', meta: await sharp(data).metadata() }
  }
  const meta = await sharp(raw).metadata().catch(() => { throw new UserError(`${file.name} is not a readable image.`) })
  let format: string = meta.format ?? ''
  if (format === 'jpeg') format = 'jpg'
  if (format === 'heif' && meta.compression === 'av1') format = 'avif'
  if (!MIME[format]) throw new UserError(`Unsupported image format: ${format || 'unknown'}.`)
  return { raw, data: raw, format, meta }
}

async function encode(img: Sharp, to: string, q: number, lossless = false): Promise<Buffer> {
  switch (to) {
    case 'jpg': return img.flatten({ background: '#fff' }).jpeg({ quality: q, mozjpeg: true }).toBuffer()
    case 'png': return img.png(lossless
      ? { compressionLevel: 9, adaptiveFiltering: true, effort: 10, palette: false }
      : { palette: true, quality: q, colours: q <= 60 ? 128 : 256, compressionLevel: 9, effort: 10 }).toBuffer()
    case 'webp': return img.webp({ quality: q, lossless, effort: 6 }).toBuffer()
    case 'avif': return img.avif({ quality: q, lossless, effort: 5 }).toBuffer()
    case 'gif': return img.gif({ effort: 10, colours: q >= 90 ? 256 : q >= 75 ? 192 : 128 }).toBuffer()
    case 'bmp': {
      const { data, info } = await img.flatten({ background: '#fff' }).toColourspace('srgb').raw().toBuffer({ resolveWithObject: true })
      const abgr = Buffer.alloc(info.width * info.height * 4)
      for (let i = 0, j = 0; i < abgr.length; i += 4, j += info.channels) { abgr[i + 1] = data[j + 2]; abgr[i + 2] = data[j + 1]; abgr[i + 3] = data[j] }
      return bmp.encode({ data: abgr, width: info.width, height: info.height }).data
    }
    default: throw new UserError('Unsupported target format.')
  }
}

export async function imageOp(op: string, file: Upload, o: Record<string, any>): Promise<Output> {
  const { raw, data, format, meta } = await load(file)
  const animated = (meta.pages ?? 1) > 1
  // rotate() bakes in the EXIF orientation before metadata is dropped.
  let img = animated ? sharp(data, { animated: true }) : sharp(data).rotate().keepIccProfile()
  const target = o.format && o.format !== 'same' ? String(o.format) : format
  if (animated && !['gif', 'webp'].includes(target)) img = sharp(data).rotate()
  const lossless = o.mode === 'lossless'
  const q = o.mode === 'custom' ? clamp(o.quality, 1, 100, 75) : PRESET[o.mode]?.[target] ?? (o.quality != null ? clamp(o.quality, 1, 100, 90) : 92)
  const max = clamp(o.maxSide, 0, 20000, 0)
  const done = (buf: Buffer, suffix: string, ext: string, note?: string): Output =>
    ({ data: buf, name: `${stem(file.name)}-${suffix}.${ext}`, type: MIME[ext], note })

  switch (op) {
    case 'img-compress': {
      if (lossless && ['jpg', 'bmp'].includes(target)) throw new UserError('Lossless optimization is available for PNG, WebP and AVIF only.')
      if (max) img = img.resize({ width: max, height: max, fit: 'inside', withoutEnlargement: true })
      const buf = await encode(img, target, q, lossless)
      if (buf.length >= raw.length) return { ...done(raw, 'original', format), notReduced: true, note: 'These settings could not make the file smaller. It is already well optimized.' }
      return done(buf, 'compressed', target)
    }
    case 'img-convert':
      return done(await encode(img, target, q, target === 'png'), 'converted', target,
        animated && !['gif', 'webp'].includes(target) ? 'Only the first animation frame was converted.' : undefined)
    case 'img-resize': {
      const w = clamp(o.width, 0, 16000, 0), h = clamp(o.height, 0, 16000, 0), pct = clamp(o.percent, 1, 400, 100)
      const width = w || (h ? undefined : Math.round(meta.width! * pct / 100))
      img = img.resize({ width, height: h || undefined, fit: w && h ? (o.fit === 'stretch' ? 'fill' : o.fit === 'crop' ? 'cover' : 'inside') : 'inside' })
      return done(await encode(img, target, q, target === 'png'), 'resized', target)
    }
    case 'img-transform': {
      // Flatten orientation first so the chosen rotation is applied to what the user sees.
      let t = sharp(await sharp(data).rotate().png().toBuffer()).rotate(clamp(o.angle, -360, 360, 0), { background: { r: 0, g: 0, b: 0, alpha: 0 } })
      if (o.flip === 'horizontal') t = t.flop()
      if (o.flip === 'vertical') t = t.flip()
      if (o.grayscale === 'yes') t = t.grayscale()
      return done(await encode(t, target, 92, target === 'png'), 'edited', target, animated ? 'Only the first animation frame was edited.' : undefined)
    }
    case 'img-crop': {
      const upright = await sharp(data).rotate().png().toBuffer()
      const m = await sharp(upright).metadata()
      const left = Math.round(clamp(o.left, 0, m.width! - 1, 0)), top = Math.round(clamp(o.top, 0, m.height! - 1, 0))
      const area = { left, top, width: Math.round(clamp(o.width, 1, m.width! - left, m.width!)), height: Math.round(clamp(o.height, 1, m.height! - top, m.height!)) }
      return done(await encode(sharp(upright).extract(area), target, 92, target === 'png'), 'cropped', target, animated ? 'Only the first animation frame was cropped.' : undefined)
    }
    case 'img-strip':
      return done(await encode(img, target, 92, ['png', 'webp'].includes(target)), 'clean', target,
        target === 'jpg' || target === 'avif' ? 'Metadata removed. This format was re-encoded at high quality.' : 'Metadata removed.')
    default: throw new UserError('Unknown image operation.')
  }
}

const SIZES: Record<string, [number, number]> = { a4: [595.28, 841.89], a3: [841.89, 1190.55], letter: [612, 792], legal: [612, 1008] }
const MM = 72 / 25.4

export async function imagesToPdf(files: Upload[], o: Record<string, any>): Promise<Output> {
  const pdf = await PDFDocument.create()
  const margin = clamp(o.margin, 0, 100, 10) * MM
  const rotations: number[] = Array.isArray(o.rotations) ? o.rotations : []
  for (const [i, file] of files.entries()) {
    const { data, format, meta } = await load(file)
    const angle = Number(rotations[i] ?? 0) % 360
    const optimize = o.optimize && o.optimize !== 'none'
    const q = o.optimize === 'max' ? 55 : 78
    const upright = !angle && (meta.orientation ?? 1) === 1
    let bytes: Buffer, isPng: boolean
    if (!optimize && upright && format === 'jpg' && meta.space !== 'cmyk') { bytes = data; isPng = false }
    else {
      // EXIF orientation and the user's rotation are separate passes.
      let base = sharp(await sharp(data).rotate().png().toBuffer())
      if (angle) base = sharp(await base.rotate(angle).png().toBuffer())
      isPng = !optimize && format !== 'jpg'
      bytes = isPng ? await base.png({ compressionLevel: 9 }).toBuffer()
        : await base.flatten({ background: '#fff' }).jpeg({ quality: optimize ? q : 95, mozjpeg: true }).toBuffer()
    }
    const m = await sharp(bytes).metadata()
    let [pw, ph] = o.pageSize === 'custom'
      ? [clamp(o.customW, 20, 2000, 210) * MM, clamp(o.customH, 20, 2000, 297) * MM]
      : SIZES[o.pageSize] ?? SIZES.a4
    const landscape = o.orientation === 'landscape' || (o.orientation === 'auto' && m.width! > m.height!)
    if (o.pageSize !== 'custom' || o.orientation !== 'auto') [pw, ph] = landscape ? [Math.max(pw, ph), Math.min(pw, ph)] : [Math.min(pw, ph), Math.max(pw, ph)]
    const bw = pw - 2 * margin, bh = ph - 2 * margin
    if (bw <= 0 || bh <= 0) throw new UserError('Margins are larger than the page.')
    if (o.fit === 'fill') {
      const ratio = bw / bh
      const cw = Math.min(m.width!, Math.round(m.height! * ratio)), ch = Math.min(m.height!, Math.round(m.width! / ratio))
      const cut = sharp(bytes).extract({ left: Math.floor((m.width! - cw) / 2), top: Math.floor((m.height! - ch) / 2), width: cw, height: ch })
      bytes = isPng ? await cut.png().toBuffer() : await cut.jpeg({ quality: optimize ? q : 95, mozjpeg: true }).toBuffer()
    }
    if (optimize) {
      // Cap resolution at what the printed box needs.
      const dpi = o.optimize === 'max' ? 110 : 170
      bytes = await sharp(bytes).resize({ width: Math.round(bw / 72 * dpi), height: Math.round(bh / 72 * dpi), fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: q, mozjpeg: true }).toBuffer()
    }
    const image = isPng ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes)
    const s = Math.min(bw / image.width, bh / image.height)
    const w = image.width * s, h = image.height * s
    pdf.addPage([pw, ph]).drawImage(image, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h })
  }
  const out = Buffer.from(await pdf.save())
  return { data: out, name: `${stem(files[0].name)}-images.pdf`, type: 'application/pdf', note: `${files.length} page(s).` }
}
