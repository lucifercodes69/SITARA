// Opens the app and runs one job through every bundled engine. Usage: node smoke.js <app executable> [app args]
const { _electron } = require('playwright')

;(async () => {
  const app = await _electron.launch({ executablePath: process.argv[2], args: process.argv.slice(3), timeout: 120000 })
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.waitForSelector('text=Works offline', { timeout: 60000 })

  const results = await page.evaluate(async () => {
    const results = []
    const run = async (op, files, options = {}) => {
      const body = new FormData()
      body.append('options', JSON.stringify(options))
      files.forEach(([blob, name]) => body.append('files', blob, name))
      const res = await fetch('/api/process/' + op, { method: 'POST', body })
      const blob = await res.blob()
      results.push({ op, ok: res.ok, bytes: blob.size, error: res.ok ? '' : await blob.text() })
      return blob
    }
    const canvas = document.createElement('canvas')
    canvas.width = 1400; canvas.height = 500
    const g = canvas.getContext('2d')
    g.fillStyle = '#fff'; g.fillRect(0, 0, 1400, 500)
    g.fillStyle = '#000'; g.font = 'bold 110px Arial'; g.fillText('HELLO SITARA', 80, 280)
    const png = await new Promise(r => canvas.toBlob(r, 'image/png'))

    await run('img-compress', [[png, 'a.png']])
    await run('img-convert', [[png, 'a.png']], { format: 'avif' })
    const pdf = [await run('images-to-pdf', [[png, 'a.png']]), 'a.pdf']
    await run('pdf-compress', [pdf])
    await run('pdf-to-jpg', [pdf])
    const locked = await run('pdf-protect', [pdf], { password: 'test123' })
    await run('pdf-unlock', [[locked, 'b.pdf']], { password: 'test123' })
    const text = await (await run('pdf-ocr', [pdf], { output: 'txt', lang: 'eng' })).text()
    results.push({ op: 'ocr reads the text', ok: /HELLO/i.test(text), bytes: text.length, error: text })
    await run('pdf-ocr', [pdf], { lang: 'eng+hin' })
    await run('office-to-pdf', [[new Blob(['id,name\n007,Asha\n']), 't.csv']])
    const docx = await run('pdf-to-word', [pdf])
    await run('office-to-pdf', [[docx, 'w.docx']])
    await run('pdf-to-ppt', [pdf])
    const [sheet] = [await run('data-csv-to-excel', [[new Blob(['id,name\n007,Asha\n']), 't.csv']])]
    await run('office-to-pdf', [[sheet, 's.xlsx']])
    await run('pdf-to-excel', [[await run('office-to-pdf', [[new Blob(['id,name\n1,Asha\n']), 'u.csv']]), 'u.pdf']])
    return results
  })

  console.table(results)
  await app.close()
  if (errors.length || results.some(r => !r.ok)) { console.error(errors); process.exit(1) }
})().catch(e => { console.error(e); process.exit(1) })
