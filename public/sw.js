// Network-first for same-origin GETs, cached copy when offline. Supabase calls (other origin) are never cached.
// ponytail: cache only grows with new hashed assets; bump C to clear it if that ever matters.
const C = 'ssc-v1'
self.addEventListener('install', (e) => { e.waitUntil(caches.open(C).then((c) => c.add('/'))); self.skipWaiting() })
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const r = e.request
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return
  const key = r.mode === 'navigate' ? '/' : r // SPA: every page is index.html
  e.respondWith(fetch(r).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(C).then((c) => c.put(key, copy)) }
    return res
  }).catch(() => caches.match(key)))
})
