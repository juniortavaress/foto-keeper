// Tela de fotos completa: grade, seleção ao segurar e as ações (favoritar, adicionar, mover, enviar, apagar).
// Usado por:
//   - pages/albums/Albums.jsx
//   - pages/favorites/Favorites.jsx
//   - pages/loose-photos/LoosePhotos.jsx
//   - pages/photos/Photos.jsx

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useConfirm } from '../../confirm/ConfirmContext';
import usePhotoActions from '../../hooks/usePhotoActions';
import useSelection from '../../hooks/useSelection';
import MovePhotosModal from '../../ui/modals/photos/MovePhotosModal';
import { photosText } from '../../utils/photos';
import Layout from '../layout/Layout';
import { IconAddTo, IconClose, IconHeart, IconMove, IconTrash } from '../icons';
import PhotoGrid from './PhotoGrid';
import SelectionBars from './SelectionBars';

/**
 * layout:  props do Layout (title, actions, crumbs...) quando ninguém está selecionado
 * photos:  lista já carregada
 * group:   'day' | 'year'
 * album:   { id, name, kind } quando a tela é um álbum (permite "Tirar daqui" em álbum só de fotos)
 * empty:   o que mostrar sem fotos
 */
export default function PhotoBrowser({ layout, photos, group = 'day', album, empty }) {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const actions = usePhotoActions();
  const selection = useSelection();
  const [moving, setMoving] = useState(null); // 'move' | 'add'
  const ids = [...selection.ids];

  const open = (photo) => navigate(`/foto/${photo.id}`, { state: { ids: photos.map((p) => p.id) } });

  const allFavorite = ids.length > 0 && photos.filter((p) => selection.ids.has(p.id)).every((p) => p.favorite);

  async function trash() {
    const ok = await confirm({
      title: `Apagar ${photosText(ids.length)}?`,
      message: 'Vão para a lixeira (aqui e no OneDrive). Dá para recuperar pelo Menu › Lixeira.',
      confirmLabel: 'Mandar para a lixeira',
    });
    if (ok) await actions.trash(ids).then(selection.clear, () => {});
  }

  const selectionActions = [
    { key: 'fav', label: allFavorite ? 'Desfavoritar' : 'Favoritar', icon: IconHeart,
      onClick: () => actions.favorite(ids, !allFavorite).then(selection.clear, () => {}) },
    { key: 'add', label: 'Adicionar', icon: IconAddTo, onClick: () => setMoving('add') },
    { key: 'move', label: 'Mover', icon: IconMove, onClick: () => setMoving('move') },
    ...(album?.kind === 'virtual' ? [{ key: 'out', label: 'Tirar daqui', icon: IconClose,
      onClick: () => actions.remove(ids, album.id, album.name).then(selection.clear, () => {}) }] : []),
    { key: 'trash', label: 'Apagar', icon: IconTrash, danger: true, onClick: trash },
  ];

  const header = selection.active && (
    <SelectionBars count={selection.ids.size} onCancel={selection.clear}
      onAll={() => selection.selectAll(photos)} actions={selectionActions} />
  );

  return (
    <Layout {...layout} header={header || undefined}>
      {photos.length ? <PhotoGrid photos={photos} group={group} selection={selection} onOpen={open} /> : empty}
      {moving && (
        <MovePhotosModal ids={ids} mode={moving} fromName={album?.kind === 'album' ? album.name : undefined}
          onDone={selection.clear} onClose={() => setMoving(null)} />
      )}
    </Layout>
  );
}
