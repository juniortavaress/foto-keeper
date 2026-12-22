// Miniaturas guardadas no aparelho (cache "thumbs" do service worker): contar, baixar todas e apagar.
// Usado por:
//   - pages/menu/Menu.jsx
//   - shared/auth/AuthContext.jsx

const THUMBS = 'thumbs'; // mesmo nome do sw.js
const PARALLEL = 6;

/** O aparelho consegue guardar? (só no app publicado: no dev não há service worker) */
export const thumbCacheAvailable = () => 'caches' in window && !!navigator.serviceWorker?.controller;

/** { count, bytes } do que já está guardado. */
export async function thumbCacheUsage() {
  if (!('caches' in window)) return { count: 0, bytes: 0 };
  const cache = await caches.open(THUMBS);
  const responses = await cache.matchAll();
  let bytes = 0;
  for (const r of responses) bytes += Number(r.headers.get('content-length')) || 0;
  return { count: responses.length, bytes };
}

/** Baixa as que faltam; onProgress(feitas, total). O service worker guarda cada uma ao passar. */
export async function downloadThumbs(ids, onProgress, signal) {
  const cache = await caches.open(THUMBS);
  const have = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
  const missing = ids.filter((id) => !have.has(`/api/photos/${id}/thumb`));
  let done = ids.length - missing.length;
  onProgress(done, ids.length);
  let next = 0;
  const worker = async () => {
    while (next < missing.length && !signal?.aborted) {
      const id = missing[next++];
      await fetch(`/api/photos/${id}/thumb`, { signal }).then((r) => r.arrayBuffer()).catch(() => null);
      onProgress(++done, ids.length);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
}

/** Apaga tudo (ao sair da conta: são fotos pessoais). */
export const clearThumbCache = () => ('caches' in window ? caches.delete(THUMBS) : Promise.resolve(false));

/** "123 MB" */
export const formatBytes = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
