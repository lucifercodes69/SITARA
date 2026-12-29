export type Category = 'pdf' | 'image' | 'document' | 'archive' | 'code'
export const CATEGORIES: Record<Category, string> = { pdf: 'PDF Tools', image: 'Image Tools', document: 'Document Tools', archive: 'Archive Tools', code: 'QR & Barcode' }

export interface Field {
  key: string; label: string; type: 'select' | 'number' | 'range' | 'text' | 'password'
  options?: [string, string][]; def?: string; placeholder?: string; showIf?: [string, string]
}
export interface Tool {
  id: string; name: string; desc: string; cat: Category; keywords: string
  kind?: 'process' | 'text' | 'zip' | 'unzip' | 'qr'
  op?: string; accept?: string; formats?: string; multiple?: boolean; fields?: Field[]; popular?: boolean; planned?: boolean
}

const IMG = '.jpg,.jpeg,.png,.webp,.avif,.gif,.bmp'
const IMG_LABEL = 'JPG, PNG, WebP, AVIF, GIF, BMP'
const FORMATS: [string, string][] = [['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP'], ['avif', 'AVIF'], ['gif', 'GIF'], ['bmp', 'BMP']]
const KEEP: [string, string][] = [['same', 'Same as original'], ...FORMATS]

const compressFields: Field[] = [
  { key: 'mode', label: 'Compression', type: 'select', def: 'balanced', options: [['max', 'Maximum'], ['balanced', 'Balanced'], ['best', 'Best quality'], ['custom', 'Custom'], ['lossless', 'Lossless (PNG, WebP, AVIF)']] },
  { key: 'quality', label: 'Quality', type: 'range', def: '75', showIf: ['mode', 'custom'] },
  { key: 'format', label: 'Output format', type: 'select', def: 'same', options: [['same', 'Same as original'], ['webp', 'WebP (usually much smaller)'], ['avif', 'AVIF (smallest, slower)'], ['jpg', 'JPG']] },
  { key: 'maxSide', label: 'Limit longest side (px, optional)', type: 'number', placeholder: 'Keep original size' },
]

const t = (x: Tool) => x
const img = (id: string, name: string, desc: string, op: string, keywords: string, fields: Field[], extra: Partial<Tool> = {}) =>
  t({ id, name, desc, cat: 'image', op, keywords, fields, accept: IMG, formats: IMG_LABEL, multiple: true, ...extra })
const convert = (from: string, to: string) =>
  img(`${from}-to-${to}`, `${from.toUpperCase()} to ${to.toUpperCase()}`, `Convert ${from.toUpperCase()} files into ${to.toUpperCase()}.`, 'img-convert',
    `convert ${from} ${to}`, [{ key: 'format', label: 'Target format', type: 'select', def: to, options: FORMATS }, { key: 'quality', label: 'Quality', type: 'range', def: '90' }],
    { accept: from === 'jpg' ? '.jpg,.jpeg' : `.${from}`, formats: from.toUpperCase() })
const pdf = (id: string, name: string, desc: string, keywords: string, fields: Field[] = [], extra: Partial<Tool> = {}) =>
  t({ id, name, desc, cat: 'pdf', op: id, keywords, fields, accept: '.pdf', formats: 'PDF', ...extra })
const pages: Field = { key: 'pages', label: 'Pages', type: 'text', placeholder: 'e.g. 1-3,5' }
const office = (id: string, name: string, accept: string) =>
  t({ id, name, desc: `Turn ${accept.split(',')[0].slice(1).toUpperCase()} files into PDF.`, cat: 'document', op: 'office-to-pdf', keywords: `convert office ${accept} pdf`, accept, formats: accept.replace(/\./g, '').toUpperCase(), multiple: true })
const text = (id: string, name: string, desc: string) => t({ id, name, desc, cat: 'document', kind: 'text', keywords: 'text ' + desc })
const later = (cat: Category, names: string) => names.split('|').map(name =>
  t({ id: 'planned-' + name.toLowerCase().replace(/\W+/g, '-'), name, desc: 'Not built yet.', cat, keywords: name, planned: true }))

export const TOOLS: Tool[] = [
  pdf('pdf-compress', 'Compress PDF', 'Shrink embedded images and optimize structure.', 'reduce file size smaller optimize', [
    { key: 'mode', label: 'Compression', type: 'select', def: 'recommended', options: [['max', 'Maximum'], ['recommended', 'Recommended'], ['high', 'High quality'], ['custom', 'Custom'], ['lossless', 'Lossless only']] },
    { key: 'dpi', label: 'Image DPI', type: 'number', def: '130', showIf: ['mode', 'custom'] }], { popular: true, multiple: true }),
  t({ id: 'images-to-pdf', name: 'Images to PDF', desc: 'Combine and reorder images into one PDF.', cat: 'image', op: 'images-to-pdf', keywords: 'jpg to pdf png combine images merge multiple', accept: IMG, formats: IMG_LABEL, multiple: true, popular: true, fields: [
    { key: 'pageSize', label: 'Page size', type: 'select', def: 'a4', options: [['a4', 'A4'], ['a3', 'A3'], ['letter', 'Letter'], ['legal', 'Legal'], ['custom', 'Custom']] },
    { key: 'customW', label: 'Width (mm)', type: 'number', def: '210', showIf: ['pageSize', 'custom'] },
    { key: 'customH', label: 'Height (mm)', type: 'number', def: '297', showIf: ['pageSize', 'custom'] },
    { key: 'orientation', label: 'Orientation', type: 'select', def: 'auto', options: [['auto', 'Match each image'], ['portrait', 'Portrait'], ['landscape', 'Landscape']] },
    { key: 'margin', label: 'Margin (mm)', type: 'number', def: '10' },
    { key: 'fit', label: 'Placement', type: 'select', def: 'fit', options: [['fit', 'Fit whole image'], ['fill', 'Fill page (crops edges)']] },
    { key: 'optimize', label: 'Compress images', type: 'select', def: 'balanced', options: [['none', 'No, keep quality'], ['balanced', 'Balanced'], ['max', 'Maximum']] }] }),
  img('img-compress', 'Compress Images', 'Real re-encoding for JPG, PNG, WebP and AVIF, one or many.', 'img-compress', 'compress jpg jpeg png webp avif bulk reduce file size optimize lossless', compressFields, { popular: true }),
  img('img-convert', 'Convert Images', 'Convert between common image formats in bulk.', 'img-convert', 'converter jpg png webp avif gif bmp bulk', [
    { key: 'format', label: 'Target format', type: 'select', def: 'webp', options: FORMATS }, { key: 'quality', label: 'Quality', type: 'range', def: '90' }], { popular: true }),
  img('img-resize', 'Resize Images', 'Resize by pixels or percentage.', 'img-resize', 'resizer dimensions scale bulk', [
    { key: 'percent', label: 'Scale (%), used if width and height are empty', type: 'number', def: '50' },
    { key: 'width', label: 'Width (px)', type: 'number' }, { key: 'height', label: 'Height (px)', type: 'number' },
    { key: 'fit', label: 'When both are set', type: 'select', def: 'inside', options: [['inside', 'Fit inside'], ['crop', 'Crop to fill'], ['stretch', 'Stretch']] },
    { key: 'format', label: 'Output format', type: 'select', def: 'same', options: KEEP }], { popular: true }),
  img('img-transform', 'Rotate, Flip, Grayscale', 'Quick edits applied to one or many images.', 'img-transform', 'rotator flipper black and white', [
    { key: 'angle', label: 'Rotate', type: 'select', def: '0', options: [['0', 'None'], ['90', '90° right'], ['180', '180°'], ['270', '90° left']] },
    { key: 'flip', label: 'Flip', type: 'select', def: 'none', options: [['none', 'None'], ['horizontal', 'Horizontal'], ['vertical', 'Vertical']] },
    { key: 'grayscale', label: 'Grayscale', type: 'select', def: 'no', options: [['no', 'No'], ['yes', 'Yes']] }]),
  img('img-strip', 'Remove Image Metadata', 'Strip EXIF data such as GPS location.', 'img-strip', 'exif privacy remover', []),
  ...[['jpg', 'png'], ['png', 'jpg'], ['jpg', 'webp'], ['png', 'webp'], ['webp', 'jpg'], ['webp', 'png'], ['jpg', 'avif'], ['png', 'avif'], ['avif', 'jpg'], ['avif', 'png'], ['gif', 'png'], ['png', 'gif'], ['bmp', 'jpg'], ['jpg', 'bmp']].map(([a, b]) => convert(a, b)),
  pdf('pdf-merge', 'Merge PDF', 'Join PDFs in the order you choose.', 'combine', [], { multiple: true, popular: true }),
  pdf('pdf-split', 'Split PDF', 'Split into several files, delivered as ZIP.', 'separate', [{ key: 'every', label: 'Pages per file', type: 'number', def: '1' }]),
  pdf('pdf-to-jpg', 'PDF to JPG', 'Render each page as an image.', 'convert images', [{ key: 'dpi', label: 'DPI', type: 'number', def: '150' }]),
  pdf('pdf-rotate', 'Rotate PDF', 'Rotate all or selected pages.', 'turn', [{ key: 'angle', label: 'Rotate', type: 'select', def: '90', options: [['90', '90° right'], ['180', '180°'], ['270', '90° left']] }, { ...pages, label: 'Pages (empty = all)' }]),
  pdf('pdf-reorder', 'Reorder PDF Pages', 'Type the new page order.', 'organize arrange', [{ ...pages, label: 'New order (every page once)', placeholder: 'e.g. 3,1,2' }]),
  pdf('pdf-delete', 'Delete PDF Pages', 'Remove pages you do not need.', 'remove', [pages]),
  pdf('pdf-extract', 'Extract PDF Pages', 'Save selected pages as a new PDF.', 'select', [pages]),
  pdf('pdf-protect', 'Protect PDF', 'Add AES-256 password encryption.', 'password encrypt lock', [{ key: 'password', label: 'New password', type: 'password' }]),
  pdf('pdf-unlock', 'Unlock PDF', 'Remove a password you know, from files you may access.', 'remove password decrypt', [{ key: 'password', label: 'Current password', type: 'password' }]),
  pdf('pdf-to-text', 'PDF to Text', 'Extract selectable text.', 'txt extract'),
  office('word-to-pdf', 'Word to PDF', '.docx,.doc,.odt,.rtf'),
  office('excel-to-pdf', 'Excel to PDF', '.xlsx,.xls,.ods'),
  office('ppt-to-pdf', 'PowerPoint to PDF', '.pptx,.ppt,.odp'),
  text('word-counter', 'Word Counter', 'Count words, characters, lines and reading time.'),
  text('case-converter', 'Case Converter', 'UPPER, lower, Title and Sentence case.'),
  text('dedupe', 'Duplicate Line Remover', 'Keep only unique lines.'),
  text('whitespace', 'Whitespace Cleaner', 'Trim spaces and blank lines.'),
  t({ id: 'zip-create', name: 'Create ZIP', desc: 'Bundle many files into one archive.', cat: 'archive', kind: 'zip', keywords: 'multiple files compress archive', multiple: true }),
  t({ id: 'zip-extract', name: 'Open ZIP', desc: 'View and extract files from a ZIP.', cat: 'archive', kind: 'unzip', keywords: 'extractor viewer unzip archive', accept: '.zip' }),
  t({ id: 'qr', name: 'QR Code Generator', desc: 'Download as PNG or SVG.', cat: 'code', kind: 'qr', keywords: 'barcode link' }),
  ...later('pdf', 'PDF to Word|PDF to Excel|PDF to PowerPoint|OCR PDF|Add Page Numbers|Add Watermark|Crop PDF|Add Images to PDF|PDF Metadata Editor|Annotate PDF|Fill PDF Forms'),
  ...later('image', 'Image Cropper|Image Metadata Viewer'),
  ...later('document', 'CSV to Excel|Excel to CSV|CSV to PDF|CSV to JSON|JSON to CSV|XML to CSV|Split CSV|Split Excel'),
  ...later('archive', 'Split Large Files'),
  ...later('code', 'QR Code Scanner|Barcode Generator|Barcode Reader'),
]

export function search(q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(w => w && !['a', 'the'].includes(w))
  return TOOLS.map(tool => {
    const name = tool.name.toLowerCase(), hay = `${name} ${tool.desc} ${tool.keywords} ${CATEGORIES[tool.cat]}`.toLowerCase()
    const score = words.every(w => hay.includes(w)) ? 1 + words.filter(w => name.includes(w)).length + (name === q.toLowerCase() ? 10 : 0) - (tool.planned ? .5 : 0) : 0
    return { tool, score }
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).map(x => x.tool)
}
