// Favoritar sem internet: guarda a escolha no aparelho e manda ao servidor quando a rede voltar.
// Usado por:
//   - shared/auth/AuthContext.jsx
//   - shared/hooks/usePhotoActions.js

import { api } from '../../api/client';
import { setWhere } from '../../api/store';

const KEY = 'pendingFavorites'; // { [id]: true|false }, a última escolha de cada foto vale

const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

/** Muda na tela na hora (listas e a foto aberta) sem esperar o servidor. */
export function markFavorite(ids, value) {
  const set = new Set(ids);
  const fix = (p) => (p && set.has(p.id) ? { ...p, favorite: value } : p);
  setWhere((k) => k.startsWith('photos') || k.startsWith('nodes/'), (d) => (Array.isArray(d) ? d.map(fix) : fix(d)));
}

export function queueFavorite(ids, value) {
  const all = read();
  for (const id of ids) all[id] = value;
  localStorage.setItem(KEY, JSON.stringify(all));
}

/** Manda o que ficou pendente; o que falhar fica para a próxima. */
export async function flushFavorites() {
  const all = read();
  const ids = Object.keys(all);
  if (!ids.length) return;
  for (const value of [true, false]) {
    const group = ids.filter((id) => all[id] === value).map(Number);
    if (group.length) await api.post('photos/favorite', { ids: group, value });
  }
  // Só apaga as que foram mandadas (pode ter entrado outra escolha enquanto isso)
  const now = read();
  for (const id of ids) if (now[id] === all[id]) delete now[id];
  localStorage.setItem(KEY, JSON.stringify(now));
}

export const clearPendingFavorites = () => localStorage.removeItem(KEY);
