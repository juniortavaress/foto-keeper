/* Service worker: deixa o app instalável e abrindo rápido.
   - shell (a página): rede primeiro, a última cópia quando estiver offline
   - /assets/*: nome com hash, guardado para sempre
   - fontes: guardadas conforme carregam
   - miniaturas (/api/photos/<id>/thumb): guardadas no aparelho, como a galeria do celular; saem ao sair da conta
   - o resto da /api (dados) nunca entra no cache */
const VERSION = 'v2';
const SHELL = `shell-${VERSION}`;
const FONTS = `fonts-${VERSION}`;
const THUMBS = 'thumbs'; // sem versão: trocar o sw.js não apaga as miniaturas já baixadas
const KEEP = [SHELL, FONTS, THUMBS];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icons/icon-192.png'])));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request, key) {
  try {
    const response = await fetch(request);
    if (response.ok) (await caches.open(SHELL)).put(key, response.clone());
    return response;
  } catch (err) {
    const cached = await caches.match(key);
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  // Miniatura só entra se veio de verdade (opaca ocuparia vários MB na cota do navegador)
  const storable = response.ok || (response.type === 'opaque' && cacheName !== THUMBS);
  if (storable) (await caches.open(cacheName)).put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;

  if (sameOrigin && /^\/api\/photos\/\d+\/thumb$/.test(url.pathname)) {
    event.respondWith(cacheFirst(new Request(url.pathname), THUMBS)); // a mesma chave para img e para o "baixar todas"
    return;
  }
  if (sameOrigin && url.pathname.startsWith('/api/')) return; // sempre direto na rede
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, '/')); // a mesma página serve todas as rotas
    return;
  }
  if (sameOrigin && url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request, SHELL));
    return;
  }
  if (request.destination === 'font' || url.hostname === 'fonts.googleapis.com') {
    event.respondWith(cacheFirst(request, FONTS));
  }
});
