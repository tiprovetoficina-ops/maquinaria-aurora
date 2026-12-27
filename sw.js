/* Guarda la página en el celular para abrirla sin señal. Muestra lo guardado y por detrás baja la versión nueva,
   que aparece la próxima vez que se abre. Lo que va a la planilla no pasa por acá. */
const CAJA = 'maquinaria-v4';
const ARCHIVOS = ['./', 'satelite.jpg', 'app.js', 'config.js', 'manifest.webmanifest', 'icono-192.png', 'icono-512.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CAJA).then(c => c.addAll(ARCHIVOS))); });
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('maquinaria-') && x !== CAJA).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const clave = e.request.mode === 'navigate' ? './' : e.request;
  const red = fetch(e.request.mode === 'navigate' ? './' : e.request, { cache: 'no-cache' })
    .then(r => { if (r.ok) { const copia = r.clone(); return caches.open(CAJA).then(c => c.put(clave, copia)).then(() => r); } return r; });
  e.waitUntil(red.catch(() => {}));
  e.respondWith(caches.match(clave, { ignoreSearch: true }).then(g => g || red));
});
