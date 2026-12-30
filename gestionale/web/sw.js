// Conserva solo i file statici con l'impronta nel nome e la pagina "Non raggiungibile".
// Le pagine arrivano sempre dalla rete; dati, documenti ed esportazioni non passano mai da qui.
const FILE = __FILE__, CACHE = 'statici-__VERSIONE__', AVVISO = '/non-raggiungibile.html';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll([AVVISO, ...FILE].map(f => new Request(f, { cache: 'reload' }))))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match(AVVISO)));
  else if (FILE.includes(u.pathname)) e.respondWith(caches.match(u.pathname).then(r => r ?? fetch(e.request)));
});
