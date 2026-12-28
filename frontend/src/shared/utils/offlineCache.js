// Fotos guardadas no aparelho pelo service worker: miniaturas (cache "thumbs") e favoritas em boa qualidade
// (cache "favorites"). Contar o espaço, baixar e apagar.
// Usado por:
//   - pages/account/components/DeviceSettings.jsx
//   - pages/albums/Albums.jsx
//   - shared/auth/AuthContext.jsx
//   - shared/hooks/useOneDriveSync.js
//   - shared/hooks/usePhotoActions.js
//   - shared/ui/modals/photos/UploadPhotosModal.jsx

import { api } from '../../api/client';

const THUMBS = 'thumbs'; // mesmos nomes do sw.js
const FAVORITES = 'favorites';
const PARALLEL = 3; // poucos de cada vez: o servidor grátis atende tudo, inclusive a tela

/** O aparelho consegue guardar? (só no app publicado: no dev não há service worker) */
export const offlineAvailable = () => 'caches' in window && !!navigator.serviceWorker?.controller;

// Chaves do Menu, por aparelho: ligada, o aparelho acompanha sozinho (foto nova entra, a que sai é apagada)
const DEFAULTS = { thumbs: false, favorites: true };
/** A chave está ligada? name: 'thumbs' ou 'favorites'. */
export function offlineOn(name) {
  const v = localStorage.getItem(`offline:${name}`);
  return v === null ? DEFAULTS[name] : v === '1';
}
/** Liga ou desliga: ligar as miniaturas começa o download (as favoritas o Menu baixa mostrando o andamento),
 * desligar apaga do aparelho. */
export function setOfflineOn(name, on, onDone) {
  localStorage.setItem(`offline:${name}`, on ? '1' : '0');
  if (name === 'thumbs') {
    if (on) return startThumbDownload(onDone);
    stopThumbDownload();
    return clearThumbs();
  }
  return on ? Promise.resolve() : syncFavorites(); // desligou: tira as favoritas, ficam os álbuns mantidos
}

// Álbuns com "Manter baixado" (por aparelho): as fotos deles ficam junto com as favoritas
const ALBUMS_KEY = 'offline:albums';
/** Ids dos álbuns mantidos no aparelho. */
export function keptAlbums() {
  try { return JSON.parse(localStorage.getItem(ALBUMS_KEY)) || []; } catch { return []; }
}
/** Liga ou desliga o "Manter baixado" de um álbum e já baixa (ou apaga) as fotos dele. */
export function setAlbumKept(id, on) {
  const ids = keptAlbums().filter((a) => a !== id);
  localStorage.setItem(ALBUMS_KEY, JSON.stringify(on ? [...ids, id] : ids));
  return syncFavorites();
}

const SAMPLE = 40; // fotos lidas para estimar o tamanho médio

/** { count, bytes } guardados num cache. Ler milhares de respostas demora: conta pelas chaves (rápido)
 * e estima o espaço pelo tamanho médio de uma amostra. */
async function usage(name) {
  if (!('caches' in window)) return { count: 0, bytes: 0 };
  const cache = await caches.open(name);
  const keys = await cache.keys();
  if (!keys.length) return { count: 0, bytes: 0 };
  const step = Math.max(1, Math.floor(keys.length / SAMPLE));
  const sample = keys.filter((_, i) => i % step === 0).slice(0, SAMPLE);
  const sizes = await Promise.all(sample.map(async (k) => Number((await cache.match(k))?.headers.get('content-length')) || 0));
  const avg = sizes.reduce((a, b) => a + b, 0) / sizes.length;
  return { count: keys.length, bytes: Math.round(avg * keys.length) };
}
// Contar lê o cache inteiro e demora: guarda a última conta para o Menu mostrar na hora
const remembered = (name) => async () => {
  const u = await usage(name);
  localStorage.setItem(`offline:usage:${name}`, JSON.stringify(u));
  return u;
};
/** Última conta guardada ({ count, bytes } ou null), para mostrar antes da conta nova terminar. */
export function lastUsage(name) {
  try { return JSON.parse(localStorage.getItem(`offline:usage:${name === 'thumbs' ? THUMBS : FAVORITES}`)); } catch { return null; }
}
export const thumbUsage = remembered(THUMBS);
const VIDEOS_KEY = 'offline:favorites:videos';
/** Quantos vídeos entre as favoritas e os álbuns mantidos (abrem só com internet). */
export const favoriteVideos = () => Number(localStorage.getItem(VIDEOS_KEY)) || 0;
export const favoritesUsage = async () => {
  const u = await usage(FAVORITES);
  const all = { count: u.count + favoriteVideos(), bytes: u.bytes };
  localStorage.setItem(`offline:usage:${FAVORITES}`, JSON.stringify(all));
  return all;
};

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

/** Baixa as miniaturas que faltam em pacotes de 20, dois por vez, avisando a cada pacote, e apaga as de fotos
 * que saíram. Devolve { failed }: quantas não vieram por queda do pedido (a próxima volta continua de onde parou). */
export async function downloadThumbs(ids, onProgress, signal) {
  const cache = await caches.open(THUMBS);
  const have = await keysOf(cache);
  const want = new Set(ids.map((id) => `/api/photos/${id}/thumb`));
  // As de fotos que saíram vão embora em segundo plano: com milhares, esperar isso travava o "Preparando"
  Promise.all([...have].filter((k) => !want.has(k)).map((k) => cache.delete(k))).catch(() => {});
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

/** Deixa no aparelho as miniaturas de todas as fotos (se já não estiver baixando e a chave estiver ligada).
 * onDone(mensagem) ao terminar, mesmo fora do Menu; sem ele (automático) não avisa nada. */
const LIST_TIMEOUT = 90000; // servidor dormindo acorda em ~1 min; passou disso, desiste e tenta na próxima

export function startThumbDownload(onDone) {
  if (thumbJob || !offlineOn('thumbs') || !offlineAvailable()) return;
  const abort = new AbortController();
  const job = { progress: [0, 0], abort };
  thumbJob = job;
  notifyThumbs();
  const stopped = new Promise((_, reject) => abort.signal.addEventListener('abort', () => reject(new Error('stopped'))));
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), LIST_TIMEOUT));
  (async () => {
    try {
      const photos = await Promise.race([api.get('photos?view=all'), stopped, timeout]);
      const { failed } = await downloadThumbs(photos.map((p) => p.id), (done, total) => {
        job.progress = [done, total];
        if (thumbJob === job) notifyThumbs();
      }, abort.signal);
      if (abort.signal.aborted) return;
      onDone?.(failed ? `${failed} miniaturas não vieram. Vão na próxima vez que o app abrir.`
        : 'Miniaturas guardadas no aparelho.');
    } catch {
      if (!abort.signal.aborted) onDone?.('Não foi possível baixar as miniaturas. Tenta de novo quando o app abrir.');
    } finally {
      if (thumbJob === job) { thumbJob = null; notifyThumbs(); }
    }
  })();
}

/** Para na hora: o download pode ser começado de novo logo em seguida (o antigo termina sozinho). */
export function stopThumbDownload() {
  if (!thumbJob) return;
  thumbJob.abort.abort();
  thumbJob = null;
  notifyThumbs();
}

let syncing = null;
/** Deixa no aparelho a versão boa das favoritas (chave ligada) e dos álbuns mantidos, e só delas. */
export function syncFavorites(onProgress, signal) {
  if (!offlineAvailable()) return Promise.resolve();
  if (syncing) return syncing.then(() => syncFavorites(onProgress, signal)); // um de cada vez, com o pedido mais novo
  syncing = (async () => {
    const lists = await Promise.all([
      offlineOn('favorites') ? api.get('photos?view=favorites') : [],
      ...keptAlbums().map((id) => api.get(`nodes/${id}/photos`).catch(() => [])),
    ]);
    const items = [...new Map(lists.flat().map((p) => [p.id, p])).values()];
    const ids = items.filter((p) => !p.video).map((p) => p.id);
    // Vídeo é pesado demais para guardar: fica fora do cache, mas entra na conta de itens
    localStorage.setItem(VIDEOS_KEY, String(items.length - ids.length));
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

/** Acompanha as fotos que mudaram (envio, sincronização, abrir o app): miniaturas e favoritas das chaves ligadas. */
export function syncOffline() {
  startThumbDownload();
  return syncFavorites().catch(() => {});
}

/** Apaga tudo do aparelho (ao sair da conta: são fotos pessoais). */
export const clearOffline = () => (stopThumbDownload(), 'caches' in window
  ? Promise.all([caches.delete(THUMBS), caches.delete(FAVORITES)])
  : Promise.resolve());
export const clearThumbs = () => ('caches' in window ? caches.delete(THUMBS) : Promise.resolve(false));

/** "123 MB" */
export const formatBytes = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
