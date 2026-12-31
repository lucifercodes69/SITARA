// Prepares the desktop folder: one bundled server file plus the built website.
import { build } from 'esbuild'
import { cp, rm } from 'node:fs/promises'
import path from 'node:path'

const here = import.meta.dirname, root = path.join(here, '..')
await build({
  entryPoints: [path.join(root, 'server/src/index.ts')],
  outfile: path.join(here, 'server/server.mjs'),
  bundle: true, platform: 'node', format: 'esm', target: 'node22',
  external: ['sharp', 'pdfjs-dist'], // installed in desktop/node_modules
  // pdf.js takes Electron's helper process for a browser and then fails; hiding the type fixes PDF to Excel.
  banner: { js: "if (process.versions.electron) Object.defineProperty(process, 'type', { value: undefined, configurable: true }); import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url'; const require = createRequire(import.meta.url); const __filename = fileURLToPath(import.meta.url); const __dirname = fileURLToPath(new URL('.', import.meta.url));" },
  logLevel: 'warning',
})
await rm(path.join(here, 'client'), { recursive: true, force: true })
await cp(path.join(root, 'client/dist'), path.join(here, 'client'), { recursive: true })
