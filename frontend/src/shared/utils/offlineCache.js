// Fotos guardadas no aparelho pelo service worker: miniaturas (cache "thumbs") e favoritas em boa qualidade
// (cache "favorites"). Contar o espaço, baixar e apagar.
// Usado por:
//   - pages/menu/Menu.jsx
//   - shared/auth/AuthContext.jsx
//   - shared/hooks/usePhotoActions.js

import { api } from '../../api/client';

const THUMBS = 'thumbs'; // mesmos nomes do sw.js
const FAVORITES = 'favorites';
const PARALLEL = 3; // poucos de cada vez: o servidor grátis atende tudo, inclusive a tela

/** O aparelho consegue guardar? (só no app publicado: no dev não há service worker) */
export const offlineAvailable = () => 'caches' in window && !!navigator.serviceWorker?.controller;

/** { count, bytes } guardados num cache. */
async function usage(name) {
  if (!('caches' in window)) return { count: 0, bytes: 0 };
  const responses = await (await caches.open(name)).matchAll();
  let bytes = 0;
  for (const r of responses) bytes += Number(r.headers.get('content-length')) || 0;
  return { count: responses.length, bytes };
}
export const thumbUsage = () => usage(THUMBS);
export const favoritesUsage = () => usage(FAVORITES);

/** Roda `job(id)` de PARALLEL em PARALLEL, avisando onProgress(feitas, total). */
async function inParallel(items, job, onProgress, signal, startAt = 0) {
  let done = startAt;
  const total = startAt + items.length;
  onProgress?.(done, total);
  let next = 0;
  const worker = async () => {
    while (next < items.length && !signal?.aborted) {
      await job(items[next++]).catch(() => null);
      onProgress?.(++done, total);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
}

const keysOf = async (cache) => new Set((await cache.keys()).map((r) => new URL(r.url).pathname));

// 20 por pedido (um $batch do Graph): com 100 a resposta passava de 4 MB e o proxy da Vercel cortava
const BATCH = 20;
const THUMB_PARALLEL = 2;
const TRIES = 3;

// JPEG começa com FF D8; o resto (geradas aqui) é WebP
const thumbResponse = (bytes) => new Response(bytes, {
  headers: { 'Content-Type': bytes[0] === 0xff && bytes[1] === 0xd8 ? 'image/jpeg' : 'image/webp', 'Content-Length': String(bytes.length) },
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Um pacote, tentando de novo se o pedido cair. Devolve as miniaturas encontradas ou null se desistiu. */
async function fetchChunk(chunk, signal) {
  for (let attempt = 1; attempt <= TRIES && !signal?.aborted; attempt++) {
    try {
      return await api.post('photos/thumbs', { ids: chunk });
    } catch {
      if (attempt < TRIES) await wait(2000 * attempt);
    }
  }
  return null;
}

/** Baixa as miniaturas que faltam em pacotes de 20, dois por vez, avisando a cada pacote.
 * Devolve { failed }: quantas não vieram por queda do pedido (tocar de novo continua de onde parou). */
export async function downloadThumbs(ids, onProgress, signal) {
  const cache = await caches.open(THUMBS);
  const have = await keysOf(cache);
  const missing = ids.filter((id) => !have.has(`/api/photos/${id}/thumb`));
  const chunks = [];
  for (let i = 0; i < missing.length; i += BATCH) chunks.push(missing.slice(i, i + BATCH));
  let done = ids.length - missing.length;
  let failed = 0;
  let next = 0;
  onProgress?.(done, ids.length);
  const worker = async () => {
    while (next < chunks.length && !signal?.aborted) {
      const chunk = chunks[next++];
      const found = await fetchChunk(chunk, signal);
      if (found) {
        await Promise.all(Object.entries(found).map(([id, b64]) => {
          const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          return cache.put(`/api/photos/${id}/thumb`, thumbResponse(bytes));
        }));
      } else if (!signal?.aborted) failed += chunk.length;
      done += chunk.length;
      onProgress?.(done, ids.length);
    }
  };
  await Promise.all(Array.from({ length: THUMB_PARALLEL }, worker));
  return { failed };
}

// O "baixar todas" fica aqui, fora da tela: navegar pelo app não para o download
let thumbJob = null; // { progress: [feitas, total] | null, abort }
const thumbListeners = new Set();
const notifyThumbs = () => thumbListeners.forEach((fn) => fn(thumbJob?.progress ?? null));

/** Avisa fn([feitas, total] ou null) a cada mudança. Devolve a função que desliga. */
export function watchThumbDownload(fn) {
  thumbListeners.add(fn);
  fn(thumbJob?.progress ?? null);
  return () => thumbListeners.delete(fn);
}

/** Começa a baixar todas (se já não estiver baixando). onDone(mensagem) ao terminar, mesmo fora do Menu. */
export function startThumbDownload(onDone) {
  if (thumbJob) return;
  const abort = new AbortController();
  thumbJob = { progress: [0, 0], abort };
  notifyThumbs();
  (async () => {
    try {
      const photos = await api.get('photos?view=all');
      const { failed } = await downloadThumbs(photos.map((p) => p.id), (done, total) => {
        thumbJob.progress = [done, total];
        notifyThumbs();
      }, abort.signal);
      if (abort.signal.aborted) return;
      onDone?.(failed ? `${failed} miniaturas não vieram. Toque de novo para continuar de onde parou.`
        : 'Miniaturas guardadas no aparelho.');
    } catch {
      if (!abort.signal.aborted) onDone?.('Não foi possível baixar as miniaturas.');
    } finally {
      thumbJob = null;
      notifyThumbs();
    }
  })();
}

export const stopThumbDownload = () => thumbJob?.abort.abort();

let syncing = null;
/** Deixa no aparelho a versão boa de todas as favoritas (e só delas). Chamado ao abrir e ao favoritar. */
export function syncFavorites(onProgress, signal) {
  if (!offlineAvailable()) return Promise.resolve();
  if (syncing) return syncing; // um de cada vez
  syncing = (async () => {
    const ids = (await api.get('photos?view=favorites')).filter((p) => !p.video).map((p) => p.id);
    const cache = await caches.open(FAVORITES);
    const want = new Set(ids.map((id) => `/api/photos/${id}/large`));
    const have = await keysOf(cache);
    await Promise.all([...have].filter((k) => !want.has(k)).map((k) => cache.delete(k)));
    const missing = ids.filter((id) => !have.has(`/api/photos/${id}/large`));
    // ?inline=1: o backend entrega os bytes em vez de mandar para o link da Microsoft
    await inParallel(missing, async (id) => {
      const r = await fetch(`/api/photos/${id}/large?inline=1`, { signal });
      if (r.ok) await cache.put(`/api/photos/${id}/large`, r);
    }, onProgress, signal, ids.length - missing.length);
  })().finally(() => { syncing = null; });
  return syncing;
}

/** Apaga tudo do aparelho (ao sair da conta: são fotos pessoais). */
export const clearOffline = () => (stopThumbDownload(), 'caches' in window
  ? Promise.all([caches.delete(THUMBS), caches.delete(FAVORITES)])
  : Promise.resolve());
export const clearThumbs = () => ('caches' in window ? caches.delete(THUMBS) : Promise.resolve(false));

/** "123 MB" */
export const formatBytes = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
