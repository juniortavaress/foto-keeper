// Ações sobre fotos (favoritar, mover, adicionar, tirar do álbum, lixeira): chama a API, avisa e atualiza as telas.
// Usado por:
//   - pages/folders/Folders.jsx
//   - pages/trash/Trash.jsx
//   - pages/viewer/Viewer.jsx
//   - shared/components/photos/PhotoBrowser.jsx
//   - shared/ui/modals/photos/AddToAlbumModal.jsx
//   - shared/ui/modals/photos/MovePhotosModal.jsx

import { useCallback, useMemo } from 'react';
import { api } from '../../api/client';
import { refresh } from '../../api/store';
import { syncFavorites } from '../utils/offlineCache';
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
      if (message) toast(message(result.changed));
      return result;
    } catch (err) {
      toast(err.message);
      throw err;
    }
  }, [toast]);

  return useMemo(() => ({
    favorite: (ids, value) => run('photos/favorite', { ids, value },
      (n) => (value ? `${photosText(n)} nas favoritas` : `${photosText(n)} fora das favoritas`))
      .then((r) => { syncFavorites().catch(() => {}); return r; }), // baixa ou tira do aparelho
    move: (ids, folderId, name) => run('photos/move', { ids, folderId }, (n) => `${said(n, 'movida', 'movidas')} para ${name}`),
    add: (ids, nodeId, name) => run('photos/add', { ids, nodeId },
      (n) => (n ? `${said(n, 'adicionada', 'adicionadas')} a ${name}` : `Já estavam em ${name}`)),
    remove: (ids, nodeId, name) => run('photos/remove', { ids, nodeId }, (n) => `${photosText(n)} fora de ${name}`),
    trash: (ids) => run('photos/trash', { ids }, (n) => `${said(n, 'foi', 'foram')} para a lixeira`),
    restore: (ids) => run('photos/restore', { ids }, (n) => `${said(n, 'voltou', 'voltaram')} da lixeira`),
    purge: (ids) => run('trash/empty', { ids }, (n) => `${said(n, 'tirada', 'tiradas')} da lixeira`),
  }), [run]);
}
