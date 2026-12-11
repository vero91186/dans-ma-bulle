const CACHE = 'meslivres-v296';
const COVERS = 'couvertures';
const LIBS = ['lib/supabase.min.js', 'lib/jszip.min.js', 'lib/epub.min.js', 'lib/pdf.min.js', 'lib/pdf.worker.min.js', 'lib/libarchive/libarchive.js', 'lib/libarchive/worker-bundle.js', 'lib/libarchive/libarchive.wasm'];
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'synonymes.js', 'extras.js', 'extras2.js', 'extras3.js', 'extras4.js', 'extras5.js', 'extras6.js', 'extras7.js', 'extras8.js', 'extras9.js', 'extras10.js', 'extras11.js', 'extras12.js', 'extras13.js', 'extras14.js', 'lecteur.js', 'a11y.js', 'cloud.js', 'config.js', 'manifest.webmanifest', 'icon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES).then(() => Promise.all(LIBS.map(u => c.add(u).catch(() => {})))))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE && x !== COVERS && x !== 'livres-hors-ligne').map(x => caches.delete(x))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) {
    /* Couvertures : gardées sur l'appareil après le premier chargement */
    if (e.request.destination === 'image') e.respondWith(caches.open(COVERS).then(async c => {
      const hit = await c.match(e.request); if (hit) return hit;
      try { const r = await fetch(e.request); if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; } catch (err) { return Response.error(); }
    }));
    return;
  }
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && r.status === 200) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then(x => x.put(e.request, c)).catch(() => {})); }
    return r;
  }).catch(async () => (await caches.match(e.request)) || (e.request.mode === 'navigate' ? await caches.match('index.html') : Response.error())));
});
