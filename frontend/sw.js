/* sw.js · solo para cuando no hay internet: enseña /sin-conexion con las nutrias.
   Con red no toca nada: la web siempre viene del servidor (nunca una versión vieja). */
const CACHE = 'dx-sin-conexion-1';
const PAGINA = '/sin-conexion';
const COSAS = [PAGINA, '/css/fuentes.css', '/css/tokens.css', '/css/site.css', '/css/content.css', '/css/nutrias.css', '/js/vendor/purify.min.js', '/js/tt.js', '/js/nutrias-web.js', '/js/mundo/nutrias.js', '/js/mundo/actos.js', '/assets/nutrias/nutrias.json', '/assets/nutrias/nutrias.png', '/assets/wordmark.png', '/assets/favicon-32.png'];
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(COSAS.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const url = new URL(r.url);
  if (url.origin !== location.origin) return;
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).catch(async () => (await caches.match(PAGINA)) || Response.error()));
  } else if (COSAS.includes(url.pathname) && !self.navigator.onLine) {
    e.respondWith(caches.match(url.pathname).then((c) => c || fetch(r)));
  }
});
