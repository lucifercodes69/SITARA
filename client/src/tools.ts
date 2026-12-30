export type Category = 'pdf' | 'image' | 'document' | 'archive' | 'code'
export const CATEGORIES: Record<Category, string> = { pdf: 'PDF Tools', image: 'Image Tools', document: 'Document Tools', archive: 'Archive Tools', code: 'QR & Barcode' }

export interface Field {
  key: string; label: string; type: 'select' | 'number' | 'range' | 'text' | 'password'
  options?: [string, string][]; def?: string; placeholder?: string; showIf?: [string, string]
}
export interface Tool {
  id: string; name: string; desc: string; cat: Category; keywords: string
  kind?: 'process' | 'text' | 'zip' | 'unzip' | 'qr' | 'crop' | 'imgmeta' | 'reader' | 'barcode' | 'filesplit' | 'inspect' | 'annotate'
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
const data = (id: string, name: string, desc: string, accept: string, fields: Field[] = []) =>
  t({ id, name, desc, cat: 'document', op: 'data-' + id, keywords: `convert spreadsheet ${name}`, accept, formats: accept.replace(/\./g, '').toUpperCase(), multiple: true, fields })
const rowsField: Field = { key: 'rows', label: 'Rows per file (header repeats)', type: 'number', def: '1000' }
const own = (id: string, name: string, desc: string, cat: Category, kind: Tool['kind'], keywords: string) => t({ id, name, desc, cat, kind, keywords })
const positions: [string, string][] = [['bottom-center', 'Bottom centre'], ['bottom-right', 'Bottom right'], ['bottom-left', 'Bottom left'], ['top-center', 'Top centre'], ['top-right', 'Top right'], ['top-left', 'Top left']]
const mm = (key: string, label: string): Field => ({ key, label: `Cut from ${label} (mm)`, type: 'number', def: '0' })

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
  pdf('pdf-to-word', 'PDF to Word', 'Editable .docx, layout approximate.', 'convert docx doc', [], { multiple: true }),
  pdf('pdf-to-excel', 'PDF to Excel', 'Pull simple tables into .xlsx.', 'convert xlsx table spreadsheet', [], { multiple: true }),
  pdf('pdf-to-ppt', 'PDF to PowerPoint', 'Each page becomes a slide.', 'convert pptx presentation slides', [], { multiple: true }),
  pdf('pdf-ocr', 'OCR PDF', 'Make scanned pages searchable (English, Hindi).', 'scan text recognize searchable hindi', [
    { key: 'lang', label: 'Language in the scan', type: 'select', def: 'eng', options: [['eng', 'English'], ['hin', 'Hindi'], ['eng+hin', 'English + Hindi']] },
    { key: 'output', label: 'Output', type: 'select', def: 'pdf', options: [['pdf', 'Searchable PDF'], ['txt', 'Text file']] }]),
  pdf('pdf-numbers', 'Add Page Numbers', 'Number every page.', 'pagination', [
    { key: 'position', label: 'Position', type: 'select', def: 'bottom-center', options: positions },
    { key: 'style', label: 'Style', type: 'select', def: 'n', options: [['n', '1'], ['page', 'Page 1'], ['of', '1 of 10']] },
    { key: 'start', label: 'Start at', type: 'number', def: '1' }, { key: 'size', label: 'Font size', type: 'number', def: '11' }], { multiple: true }),
  pdf('pdf-watermark', 'Add Watermark', 'Stamp text across every page.', 'stamp confidential', [
    { key: 'text', label: 'Watermark text', type: 'text', placeholder: 'CONFIDENTIAL' },
    { key: 'opacity', label: 'Opacity %', type: 'range', def: '25' },
    { key: 'angle', label: 'Angle', type: 'select', def: '45', options: [['45', 'Diagonal'], ['0', 'Horizontal'], ['90', 'Vertical']] },
    { key: 'color', label: 'Colour', type: 'select', def: 'gray', options: [['gray', 'Grey'], ['red', 'Red'], ['blue', 'Blue'], ['black', 'Black']] },
    { key: 'size', label: 'Font size (empty = automatic)', type: 'number' }], { multiple: true }),
  pdf('pdf-crop', 'Crop PDF', 'Trim margins from every page.', 'trim margins', [mm('top', 'top'), mm('bottom', 'bottom'), mm('left', 'left'), mm('right', 'right')], { multiple: true }),
  pdf('pdf-add-images', 'Add Images to PDF', 'Place a logo, signature or photo on a page.', 'stamp logo signature insert', [
    { key: 'page', label: 'Page number', type: 'number', def: '1' },
    { key: 'position', label: 'Position', type: 'select', def: 'bottom-right', options: [['middle-center', 'Centre'], ...positions] },
    { key: 'width', label: 'Image width (% of page)', type: 'number', def: '30' }], { multiple: true, accept: '.pdf,.jpg,.jpeg,.png,.webp', formats: 'One PDF + JPG, PNG or WebP images' }),
  own('pdf-metadata', 'PDF Metadata Editor', 'View, edit or remove title, author and more.', 'pdf', 'inspect', 'properties author title'),
  own('pdf-fill', 'Fill PDF Forms', 'Fill in the fields of a PDF form.', 'pdf', 'inspect', 'form fields'),
  own('img-crop', 'Image Cropper', 'Drag to select the part to keep.', 'image', 'crop', 'cut trim'),
  own('img-meta', 'Image Metadata Viewer', 'See camera, date and location data.', 'image', 'imgmeta', 'exif gps info'),
  data('csv-to-excel', 'CSV to Excel', 'Turn CSV into .xlsx.', '.csv'),
  data('excel-to-csv', 'Excel to CSV', 'Each sheet becomes a CSV file.', '.xlsx'),
  t({ id: 'csv-to-pdf', name: 'CSV to PDF', desc: 'Print a CSV table as PDF.', cat: 'document', op: 'office-to-pdf', keywords: 'convert table', accept: '.csv', formats: 'CSV', multiple: true }),
  data('csv-to-json', 'CSV to JSON', 'First row becomes the keys.', '.csv'),
  data('json-to-csv', 'JSON to CSV', 'Flatten a list of records.', '.json'),
  data('xml-to-csv', 'XML to CSV', 'Repeated elements become rows.', '.xml'),
  data('split-csv', 'Split CSV', 'Break a large CSV into smaller files.', '.csv', [rowsField]),
  data('split-excel', 'Split Excel', 'Break large sheets into smaller workbooks.', '.xlsx', [rowsField]),
  own('split-file', 'Split Large Files', 'Cut any file into numbered parts.', 'archive', 'filesplit', 'parts chunks'),
  own('qr-scan', 'QR Code Scanner', 'Read a QR code from a picture.', 'code', 'reader', 'decode read'),
  own('barcode', 'Barcode Generator', 'Code 128 and EAN-13.', 'code', 'barcode', 'code128 ean13'),
  own('barcode-read', 'Barcode Reader', 'Read a barcode from a picture.', 'code', 'reader', 'decode scan'),
  own('annotate-pdf', 'Annotate PDF', 'Highlight, write and draw on pages.', 'pdf', 'annotate', 'highlight draw comment note arrow sign'),
]

export function search(q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(w => w && !['a', 'the'].includes(w))
  return TOOLS.map(tool => {
    const name = tool.name.toLowerCase(), hay = `${name} ${tool.desc} ${tool.keywords} ${CATEGORIES[tool.cat]}`.toLowerCase()
    const score = words.every(w => hay.includes(w)) ? 1 + words.filter(w => name.includes(w)).length + (name === q.toLowerCase() ? 10 : 0) - (tool.planned ? .5 : 0) : 0
    return { tool, score }
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).map(x => x.tool)
}
