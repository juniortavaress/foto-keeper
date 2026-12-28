// Cache dos dados da API: mostra na hora o que ja tem e revalida a cada montagem (304 barato com ETag).
// Coleções e álbuns também ficam no aparelho, para abrir sem carregamento.
// Usado por: vários arquivos (22 no total)

// Keys are API paths ("recipes", "recipes/3", "shopping").
import { useEffect, useSyncExternalStore } from 'react';
import { api } from './client';

const EMPTY = Object.freeze({ data: undefined, error: null });
const cache = new Map();
const inflight = new Map();
const listeners = new Set();

const emit = () => listeners.forEach((l) => l());
const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
// Coleções e álbuns (listas pequenas) ficam guardados no aparelho: a aba abre na hora, mesmo logo ao abrir o app
const SAVED = 'store:';
const keep = (key) => key === 'nodes' || /^nodes\/\d+$/.test(key);
function saved(key) {
  if (!keep(key)) return undefined;
  try {
    const raw = localStorage.getItem(SAVED + key);
    return raw ? { data: JSON.parse(raw), error: null } : undefined;
  } catch { return undefined; }
}
function entry(key) {
  if (!cache.has(key)) {
    const s = saved(key);
    if (s) cache.set(key, s);
  }
  return cache.get(key) || EMPTY;
}

function put(key, value) {
  cache.set(key, value);
  if (keep(key) && value.data !== undefined) {
    try { localStorage.setItem(SAVED + key, JSON.stringify(value.data)); } catch { /* aparelho sem espaço: só não guarda */ }
  }
  emit();
}

export function load(key) {
  if (inflight.has(key)) return inflight.get(key);
  const p = api
    .get(key)
    .then((data) => put(key, { data, error: null }))
    .catch((error) => put(key, { data: entry(key).data, error }))
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export function useData(key) {
  const snap = useSyncExternalStore(subscribe, () => (key ? entry(key) : EMPTY));
  useEffect(() => {
    if (key) load(key);
  }, [key]);
  return { data: snap.data, error: snap.error, loading: !!key && snap.data === undefined && !snap.error };
}

/** Change cached data in place (optimistic updates). No-op when nothing is cached yet. */
export function setData(key, update) {
  const e = entry(key);
  if (e.data !== undefined) put(key, { data: update(e.data), error: null });
}

export function setWhere(match, update) {
  for (const key of [...cache.keys()]) if (match(key)) setData(key, update);
}

/** Re-fetch every cached key that matches; stale data stays visible meanwhile. */
export function refresh(match) {
  return Promise.all([...cache.keys()].filter(match).map(load));
}

/** Dado já carregado de uma chave (ou undefined), sem buscar. */
export const getData = (key) => entry(key).data;

/** Procura um item já carregado em qualquer lista guardada (ex.: a foto da grade antes do detalhe chegar). */
export function peek(match) {
  for (const { data } of cache.values()) {
    if (Array.isArray(data)) {
      const found = data.find(match);
      if (found) return found;
    }
  }
  return undefined;
}

export function forget(key) {
  cache.delete(key);
  localStorage.removeItem(SAVED + key);
  emit();
}

/** Ao sair ou trocar de conta: apaga também o que estava guardado no aparelho. */
export function resetCache() {
  cache.clear();
  Object.keys(localStorage).filter((k) => k.startsWith(SAVED)).forEach((k) => localStorage.removeItem(k));
  inflight.clear();
  emit();
}
