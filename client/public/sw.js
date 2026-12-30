// Keeps a copy of the website so the installed app still opens without internet.
// File processing requests (POST, other servers) are never touched.
const CACHE = 'multitools-v1'

self.addEventListener('install', e => {
  self.skipWaiting()
  e.waitUntil(caches.open(CACHE).then(c => c.add('/')))
})
self.addEventListener('activate', e => e.waitUntil(clients.claim()))

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return
  const page = req.mode === 'navigate'
  const save = res => {
    // A missing file can come back as the HTML page; do not store that under the file's name.
    if (res.ok && (page || !res.headers.get('content-type')?.includes('text/html'))) {
      const copy = res.clone()
      e.waitUntil(caches.open(CACHE).then(c => c.put(page ? '/' : req, copy)))
    }
    return res
  }
  // Pages: newest first. Built files have unique names, so the saved copy is safe.
  if (page) e.respondWith(fetch(req).then(save).catch(() => caches.match('/')))
  else if (url.pathname.startsWith('/assets/')) e.respondWith(caches.match(req).then(hit => hit ?? fetch(req).then(save)))
})
