// CSV, Excel, JSON and XML tools.
import { readFile } from 'node:fs/promises'
import Papa from 'papaparse'
import ExcelJS from 'exceljs'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import archiver from 'archiver'
import { stem, clamp, UserError, type Upload, type Output } from './util'

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const CSV = 'text/csv; charset=utf-8'

const readText = async (f: Upload) => (await readFile(f.path, 'utf8')).replace(/^\uFEFF/, '')

function parseCsv(text: string) {
  const { data } = Papa.parse<string[]>(text, { skipEmptyLines: true })
  if (!data.length) throw new UserError('The CSV file is empty.')
  return data
}
// The byte-order mark makes Excel read the file as UTF-8.
const toCsv = (rows: unknown[][] | object) => Buffer.from('\uFEFF' + Papa.unparse(rows as any))

function zip(entries: { name: string; data: Buffer }[]) {
  return new Promise<Buffer>((resolve, reject) => {
    const a = archiver('zip'), chunks: Buffer[] = []
    a.on('data', c => chunks.push(c)).on('end', () => resolve(Buffer.concat(chunks))).on('error', reject)
    for (const e of entries) a.append(e.data, { name: e.name })
    void a.finalize()
  })
}

async function readBook(f: Upload) {
  const book = new ExcelJS.Workbook()
  await book.xlsx.readFile(f.path).catch(() => { throw new UserError('Could not read this Excel file. Only .xlsx is supported.') })
  return book
}

function cellValue(v: any): unknown {
  if (v == null) return ''
  if (v instanceof Date) return v.toISOString().replace('T00:00:00.000Z', '')
  if (typeof v !== 'object') return v
  if ('richText' in v) return v.richText.map((x: any) => x.text).join('')
  if ('hyperlink' in v) return cellValue(v.text)
  if ('error' in v) return v.error
  return cellValue(v.result)
}

function sheetRows(sheet: ExcelJS.Worksheet) {
  const rows: unknown[][] = []
  sheet.eachRow({ includeEmpty: true }, row => {
    rows.push(Array.from({ length: sheet.columnCount }, (_, i) => cellValue(row.getCell(i + 1).value)))
  })
  return rows
}

// Keep IDs, phone numbers and leading zeros as text.
const typed = (s: string) => /^-?(0|[1-9]\d*)(\.\d+)?$/.test(s) && s.replace(/\D/g, '').length <= 15 ? Number(s) : s

async function writeBook(sheets: { name: string; rows: unknown[][] }[]) {
  const book = new ExcelJS.Workbook()
  for (const s of sheets) {
    const sheet = book.addWorksheet(s.name)
    s.rows.forEach(r => sheet.addRow(r))
  }
  return Buffer.from(await book.xlsx.writeBuffer())
}

function chunks<T>(rows: T[], size: number) {
  if (Math.ceil(rows.length / size) > 500) throw new UserError('That would create more than 500 files. Use more rows per file.')
  return Array.from({ length: Math.max(1, Math.ceil(rows.length / size)) }, (_, i) => rows.slice(i * size, (i + 1) * size))
}

function flatten(value: any, prefix = '', out: Record<string, unknown> = {}) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value)) flatten(v, prefix ? `${prefix}.${k}` : k, out)
  } else out[prefix || 'value'] = Array.isArray(value) ? JSON.stringify(value) : value
  return out
}

function recordsToCsv(records: unknown[]) {
  if (!records.length) throw new UserError('There are no records to convert.')
  const flat = records.map(r => flatten(r))
  const columns = [...new Set(flat.flatMap(Object.keys))]
  return toCsv({ fields: columns, data: flat.map(r => columns.map(c => r[c] ?? '')) })
}

/** The longest list of objects anywhere in the document is treated as the rows. */
function findRows(node: any, best: any[] = []): any[] {
  if (Array.isArray(node)) {
    if (node.length > best.length && node.some(x => x && typeof x === 'object')) best = node
    for (const x of node) best = findRows(x, best)
  } else if (node && typeof node === 'object') for (const x of Object.values(node)) best = findRows(x, best)
  return best
}

export async function dataOp(op: string, f: Upload, o: Record<string, any>): Promise<Output> {
  const out = (data: Buffer, ext: string, type: string, note?: string): Output => ({ data, name: `${stem(f.name)}.${ext}`, type, note })

  switch (op) {
    case 'data-csv-to-excel': {
      const rows = parseCsv(await readText(f))
      return out(await writeBook([{ name: 'Sheet1', rows: rows.map(r => r.map(typed)) }]), 'xlsx', XLSX, `${rows.length} row(s).`)
    }
    case 'data-excel-to-csv': {
      const book = await readBook(f)
      const sheets = book.worksheets.filter(s => s.rowCount)
      if (!sheets.length) throw new UserError('The workbook is empty.')
      if (sheets.length === 1) return out(toCsv(sheetRows(sheets[0])), 'csv', CSV)
      const entries = sheets.map((s, i) => ({ name: `${i + 1}-${stem(s.name)}.csv`, data: toCsv(sheetRows(s)) }))
      return out(await zip(entries), 'zip', 'application/zip', `${sheets.length} sheets, one CSV each.`)
    }
    case 'data-csv-to-json': {
      const [head, ...rows] = parseCsv(await readText(f))
      if (!rows.length) throw new UserError('The CSV needs a header row and at least one data row.')
      const keys = head.map((h, i) => head.indexOf(h) === i && h ? h : `${h || 'column'}_${i + 1}`)
      const json = rows.map(r => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? ''])))
      return out(Buffer.from(JSON.stringify(json, null, 2)), 'json', 'application/json', `${rows.length} record(s).`)
    }
    case 'data-json-to-csv': {
      let json: any
      try { json = JSON.parse(await readText(f)) } catch { throw new UserError('This is not valid JSON.') }
      const records = Array.isArray(json) ? json : Object.values(json ?? {}).find(Array.isArray) ?? [json]
      return out(recordsToCsv(records as unknown[]), 'csv', CSV, `${(records as unknown[]).length} row(s).`)
    }
    case 'data-xml-to-csv': {
      const xml = await readText(f)
      if (XMLValidator.validate(xml) !== true) throw new UserError('This is not valid XML.')
      const doc = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', ignoreDeclaration: true, parseTagValue: false }).parse(xml)
      let rows = findRows(doc)
      if (!rows.length) rows = [Object.values(doc)[0]]
      return out(recordsToCsv(rows), 'csv', CSV, `${rows.length} row(s). The longest repeated element was used as the rows.`)
    }
    case 'data-split-csv': {
      const [head, ...rows] = parseCsv(await readText(f))
      const parts = chunks(rows, clamp(o.rows, 1, 1_000_000, 1000))
      const entries = parts.map((p, i) => ({ name: `${stem(f.name)}-${i + 1}.csv`, data: toCsv([head, ...p]) }))
      return out(await zip(entries), 'zip', 'application/zip', `${entries.length} file(s), each with the header row.`)
    }
    case 'data-split-excel': {
      const book = await readBook(f)
      const size = clamp(o.rows, 1, 1_000_000, 1000)
      const entries: { name: string; data: Buffer }[] = []
      for (const sheet of book.worksheets.filter(s => s.rowCount)) {
        const [head, ...rows] = sheetRows(sheet)
        for (const [i, part] of chunks(rows, size).entries()) {
          entries.push({ name: `${stem(f.name)}-${stem(sheet.name)}-${i + 1}.xlsx`, data: await writeBook([{ name: sheet.name, rows: [head, ...part] }]) })
          if (entries.length > 500) throw new UserError('That would create more than 500 files.')
        }
      }
      if (!entries.length) throw new UserError('The workbook is empty.')
      return out(await zip(entries), 'zip', 'application/zip', `${entries.length} file(s). Values are kept, cell styling is not.`)
    }
    default: throw new UserError('Unknown operation.')
  }
}
