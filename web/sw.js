// App shell + soundfont cache. Songs are cached separately by the app (karaoke-songs-v1).
const VER = 'karaoke-app-2.10.1';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'stage.html', 'stage-win.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png',
  'vendor/spessasynth_processor.min.js', 'vendor/soundtouch-processor.js',
  'fonts/kanit-thai-500.woff2', 'fonts/kanit-thai-600.woff2', 'fonts/kanit-thai-700.woff2', 'fonts/kanit-latin-500.woff2', 'fonts/kanit-latin-600.woff2', 'fonts/kanit-latin-700.woff2',
  'fonts/plex-thai-400.woff2', 'fonts/plex-thai-600.woff2', 'fonts/plex-latin-400.woff2', 'fonts/plex-latin-600.woff2'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VER).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('karaoke-app-') && k !== VER && k !== 'karaoke-app-user' && k !== 'karaoke-app-sf').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  if (u.pathname.endsWith('.sf2')) {
    // big, rarely changes: cache-first in its own cache
    e.respondWith(caches.open('karaoke-app-sf').then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; })));
    return;
  }
  // shell: network-first so updates arrive, fall back to cache offline
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const cl = r.clone(); caches.open(VER).then((c) => c.put(e.request, cl)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
