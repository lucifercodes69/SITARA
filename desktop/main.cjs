const { app, BrowserWindow, utilityProcess, session, shell, dialog, Menu } = require('electron')
const { randomBytes } = require('node:crypto')
const path = require('node:path')

const PREFERRED_PORT = 47831 // fixed, so saved history and favourites survive restarts
const token = randomBytes(24).toString('hex')
let server, win

function engineEnv() {
  const dir = app.isPackaged ? path.join(process.resourcesPath, 'engines') : path.join(__dirname, 'engines')
  if (process.platform !== 'win32') return {}
  return {
    GS_PATH: path.join(dir, 'gs', 'bin', 'gswin64c.exe'),
    QPDF_PATH: path.join(dir, 'qpdf', 'bin', 'qpdf.exe'),
    TESSERACT_PATH: path.join(dir, 'tesseract', 'tesseract.exe'),
    TESSDATA_PREFIX: path.join(dir, 'tesseract', 'tessdata'),
    SOFFICE_PATH: path.join(dir, 'libreoffice', 'program', 'soffice.com'),
  }
}

function startServer() {
  return new Promise((resolve, reject) => {
    server = utilityProcess.fork(path.join(__dirname, 'server', 'server.mjs'), [], {
      env: {
        ...process.env, ...engineEnv(),
        PORT: String(PREFERRED_PORT), HOST: '127.0.0.1', APP_TOKEN: token,
        CLIENT_DIST: path.join(__dirname, 'client'),
        MAX_FILE_MB: '500', MAX_TOTAL_MB: '2000', OCR_MAX_PAGES: '500', CMD_TIMEOUT_MS: '900000',
      },
      stdio: 'inherit',
    })
    server.on('message', m => m.port && resolve(m.port))
    server.on('exit', code => reject(new Error(`The processing engine stopped (code ${code}).`)))
  })
}

async function createWindow() {
  const url = `http://127.0.0.1:${await startServer()}`
  await session.defaultSession.cookies.set({ url, name: 'mt_token', value: token, httpOnly: true, sameSite: 'strict' })
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 380, minHeight: 560, backgroundColor: '#080B0D', show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  })
  win.once('ready-to-show', () => win.show())
  // Outside links open in the normal browser; the app window never leaves the app.
  win.webContents.setWindowOpenHandler(({ url: link }) => { if (/^https?:/i.test(link)) void shell.openExternal(link); return { action: 'deny' } })
  win.webContents.on('will-navigate', (e, to) => { if (!to.startsWith(url)) e.preventDefault() })
  await win.loadURL(url)
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
  app.whenReady().then(() => { Menu.setApplicationMenu(null); return createWindow() })
    .catch(e => { dialog.showErrorBox('MultiTools could not start', e.message); app.quit() })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => server?.kill())
}
