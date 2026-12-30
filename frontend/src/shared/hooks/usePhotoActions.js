// Ações sobre fotos (favoritar, mover, adicionar, tirar do álbum, lixeira): chama a API, avisa e atualiza as telas.
// Usado por:
//   - pages/duplicates/Duplicates.jsx
//   - pages/folders/Folders.jsx
//   - pages/trash/Trash.jsx
//   - pages/viewer/Viewer.jsx
//   - shared/components/photos/PhotoBrowser.jsx
//   - shared/ui/modals/photos/AddToAlbumModal.jsx
//   - shared/ui/modals/photos/MovePhotosModal.jsx

import { useCallback, useMemo } from 'react';
import { api } from '../../api/client';
import { refresh } from '../../api/store';
import { syncFavorites, syncOffline } from '../utils/offlineCache';
import { markFavorite, queueFavorite } from '../utils/pendingFavorites';
import { useToast } from '../ui/toast/ToastProvider';
import { photosText } from '../utils/photos';

// "1 foto movida" / "3 fotos movidas"
const said = (n, one, many) => `${photosText(n)} ${n === 1 ? one : many}`;

export default function usePhotoActions() {
  const toast = useToast();

  const run = useCallback(async (path, body, message) => {
    try {
      const result = await api.post(path, body);
      await refresh(() => true);
      syncOffline(); // foto que foi para a lixeira sai do aparelho
      if (message) toast(message(result.changed));
      return result;
    } catch (err) {
      toast(err.message);
      throw err;
    }
  }, [toast]);

  return useMemo(() => ({
    favorite: async (ids, value) => {
      markFavorite(ids, value); // muda na tela na hora
      try {
        const r = await api.post('photos/favorite', { ids, value });
        refresh(() => true);
        toast(value ? `${photosText(r.changed)} nas favoritas` : `${photosText(r.changed)} fora das favoritas`);
        syncFavorites().catch(() => {}); // baixa ou tira do aparelho
        return r;
      } catch (err) {
        if (typeof err?.status === 'number') { markFavorite(ids, !value); toast(err.message); throw err; }
        // Sem internet: fica guardado e vai ao servidor quando a rede voltar
        queueFavorite(ids, value);
        toast(value ? 'Favoritada. Vai para o servidor quando a internet voltar.' : 'Tirada das favoritas. Vai para o servidor quando a internet voltar.');
        return { changed: ids.length };
      }
    },
    move: (ids, folderId, name) => run('photos/move', { ids, folderId }, (n) => `${said(n, 'movido', 'movidos')} para ${name}`),
    add: (ids, nodeId, name) => run('photos/add', { ids, nodeId },
      (n) => (n ? `${said(n, 'adicionado', 'adicionados')} a ${name}` : `Já estavam em ${name}`)),
    remove: (ids, nodeId, name) => run('photos/remove', { ids, nodeId }, (n) => `${photosText(n)} fora de ${name}`),
    trash: (ids) => run('photos/trash', { ids }, (n) => `${said(n, 'foi', 'foram')} para a lixeira`),
    resolveDuplicates: (keep, remove) => run('photos/duplicates/resolve', { keep, remove },
      (n) => (n ? `${said(n, 'foi', 'foram')} para a lixeira` : 'Cópias mantidas')),
    restore: (ids) => run('photos/restore', { ids }, (n) => `${said(n, 'voltou', 'voltaram')} da lixeira`),
    purge: (ids) => run('trash/empty', { ids }, (n) => `${said(n, 'apagado', 'apagados')} de vez do app`),
  }), [run]);
}
