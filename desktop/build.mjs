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
  banner: { js: "import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url'; const require = createRequire(import.meta.url); const __filename = fileURLToPath(import.meta.url); const __dirname = fileURLToPath(new URL('.', import.meta.url));" },
  logLevel: 'warning',
})
await rm(path.join(here, 'client'), { recursive: true, force: true })
await cp(path.join(root, 'client/dist'), path.join(here, 'client'), { recursive: true })
