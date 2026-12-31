import { flushSync } from 'react-dom'

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Pull settings: [selector, reach in px, max horizontal pull, max vertical pull]. Small controls move most. */
const MAGNETS: [string, number, number, number][] = [
  ['.btn:not(:disabled), .theme-orb, .burger', 45, 11, 9],
  ['.icon:not(:disabled), .tabs button, kbd', 14, 7, 6],
  ['.sidebar > a, .sidebar .bottom button, .status, .chip, .badge, .tile', 4, 7, 3],
  ['.card, .stat', 8, 8, 8],
  ['h1, h2, main p.muted', 6, 6, 3],
  ['.searchbar, .drop, .file, .notice, .table, aside.panel, .qr', 0, 3, 3],
]

export function startCursorEffects() {
  const pulled = new Set<HTMLElement>()
  const release = () => { pulled.forEach(el => { el.style.translate = '' }); pulled.clear() }
  let frame = 0, px = 0, py = 0

  const update = () => {
    frame = 0
    if (document.documentElement.classList.contains('sliding')) return
    const next = new Map<HTMLElement, string>()
    // Read every position first, then write, so the browser lays out only once.
    for (const [selector, reach, maxX, maxY] of MAGNETS) {
      document.querySelectorAll<HTMLElement>(selector).forEach(el => {
        const r = el.getBoundingClientRect()
        const [ox = 0, oy = 0] = el.style.translate.split(' ').map(v => parseFloat(v) || 0)
        const dx = px - (r.left - ox + r.width / 2), dy = py - (r.top - oy + r.height / 2)
        const rx = r.width / 2 + reach, ry = r.height / 2 + reach
        if (Math.abs(dx) < rx && Math.abs(dy) < ry) next.set(el, `${(dx / rx * maxX).toFixed(1)}px ${(dy / ry * maxY).toFixed(1)}px`)
      })
    }
    pulled.forEach(el => { if (!next.has(el)) { el.style.translate = ''; pulled.delete(el) } })
    next.forEach((value, el) => { el.classList.add('mag'); el.style.translate = value; pulled.add(el) })
  }
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || calm()) return
    px = e.clientX; py = e.clientY
    frame ||= requestAnimationFrame(update)
  }

  addEventListener('pointermove', move)
  document.documentElement.addEventListener('pointerleave', release)
  return () => {
    cancelAnimationFrame(frame); release()
    removeEventListener('pointermove', move)
    document.documentElement.removeEventListener('pointerleave', release)
  }
}

/** Changes theme with a circle that wipes out from the clicked button. */
export function wipeTheme(next: string, apply: () => void, from: Element) {
  const root = document.documentElement
  // Colours switch at once: letting every element fade its own colour makes the change drag.
  const flip = () => {
    root.classList.add('flipping'); root.dataset.theme = next; flushSync(apply)
    getComputedStyle(root).color // apply the new colours while transitions are still off
    setTimeout(() => root.classList.remove('flipping'), 0)
  }
  if (!document.startViewTransition || calm()) return flip()
  const r = from.getBoundingClientRect()
  const x = r.left + r.width / 2, y = r.top + r.height / 2
  const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  document.startViewTransition(flip).ready.then(() => root.animate(
    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
    { duration: 480, easing: 'cubic-bezier(.22, .7, .3, 1)', pseudoElement: '::view-transition-new(root)' }))
}
