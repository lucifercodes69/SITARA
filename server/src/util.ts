import { execFile } from 'node:child_process'
import path from 'node:path'

export class UserError extends Error {}
export interface Upload { path: string; name: string; size: number }
export interface Output { data: Buffer; name: string; type: string; note?: string; notReduced?: boolean }

export const stem = (n: string) =>
  path.parse(n).name.replace(/[^\p{L}\p{N} ._-]/gu, '_').slice(0, 80) || 'file'

export const clamp = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v)
  return v === '' || v == null || !Number.isFinite(n) ? d : Math.min(hi, Math.max(lo, n))
}

// Program names differ on Windows; GS_PATH, QPDF_PATH and SOFFICE_PATH override them.
const win = process.platform === 'win32'
const BIN: Record<string, string | undefined> = {
  gs: process.env.GS_PATH ?? (win ? 'gswin64c' : 'gs'),
  qpdf: process.env.QPDF_PATH ?? 'qpdf',
  libreoffice: process.env.SOFFICE_PATH ?? (win ? 'soffice' : 'libreoffice'),
  tesseract: process.env.TESSERACT_PATH ?? 'tesseract',
}

export function run(cmd: string, args: string[], okCodes = [0]) {
  return new Promise<{ code: number; stdout: string }>((resolve, reject) => {
    execFile(BIN[cmd] ?? cmd, args, { timeout: Number(process.env.CMD_TIMEOUT_MS ?? 180_000), maxBuffer: 20 * 1024 * 1024 }, (err: any, stdout, stderr) => {
      const code = err ? (typeof err.code === 'number' ? err.code : -1) : 0
      if (err?.code === 'ENOENT') return reject(new UserError(process.env.APP_TOKEN ? 'This part is not installed. Run SITARA setup again and tick it.' : `"${cmd}" is not installed on the server.`))
      if (err?.killed) return reject(new UserError('Processing took too long and was stopped.'))
      if (!okCodes.includes(code)) { console.error(cmd, stderr); return reject(new UserError('The file could not be processed. It may be damaged or password-protected.')) }
      resolve({ code, stdout })
    })
  })
}
