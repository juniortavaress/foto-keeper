// Tela de fotos completa: grade, seleção ao segurar e as ações (favoritar, adicionar, mover, enviar, apagar).
// Usado por:
//   - pages/albums/Albums.jsx
//   - pages/favorites/Favorites.jsx
//   - pages/folders/Folders.jsx
//   - pages/loose-photos/LoosePhotos.jsx
//   - pages/photos/Photos.jsx

import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useConfirm } from '../../confirm/ConfirmContext';
import usePhotoActions from '../../hooks/usePhotoActions';
import useSelection from '../../hooks/useSelection';
import AddToAlbumModal from '../../ui/modals/photos/AddToAlbumModal';
import MovePhotosModal from '../../ui/modals/photos/MovePhotosModal';
import PhotoDateModal from '../../ui/modals/photos/PhotoDateModal';
import { photosText } from '../../utils/photos';
import Layout from '../layout/Layout';
import { IconAddTo, IconCalendar, IconClose, IconHeart, IconMove, IconTrash } from '../icons';
import PhotoGrid from './PhotoGrid';
import SelectionBars from './SelectionBars';

/**
 * layout:  props do Layout (title, actions, crumbs...) quando ninguém está selecionado
 * photos:  lista já carregada
 * album:   { id, name } quando a tela é um álbum (aparece "Tirar do álbum")
 * top:     algo antes da grade (ex.: a lista de subpastas)
 * empty:   o que mostrar sem fotos
 */
export default function PhotoBrowser({ layout, photos, album, top, empty }) {
  const navigate = useNavigate();
  const location = useLocation();
  const confirm = useConfirm();
  const actions = usePhotoActions();
  const selection = useSelection();
  const [modal, setModal] = useState(null); // 'move' | 'add' | 'date'
  const ids = [...selection.ids];
  // Fotos que saíram da tela (movidas arrastando, por exemplo) saem da seleção
  const { clear } = selection;
  const gone = ids.some((id) => !photos.some((p) => p.id === id));
  useEffect(() => { if (gone) clear(); }, [gone, clear]);

  const open = (photo) => navigate(`/foto/${photo.id}`, { state: { ids: photos.map((p) => p.id), background: location } }); // a tela fica por trás

  const allFavorite = ids.length > 0 && photos.filter((p) => selection.ids.has(p.id)).every((p) => p.favorite);

  async function trash() {
    const ok = await confirm({
      title: `Apagar ${photosText(ids.length)}?`,
      message: 'Vão para a lixeira. Dá para recuperar pelo Menu › Lixeira.',
      confirmLabel: 'Mandar para a lixeira',
    });
    if (ok) await actions.trash(ids).then(selection.clear, () => {});
  }

  const selectionActions = [
    { key: 'fav', label: allFavorite ? 'Desfavoritar' : 'Favoritar', icon: IconHeart,
      onClick: () => actions.favorite(ids, !allFavorite).then(selection.clear, () => {}) },
    { key: 'add', label: 'Adicionar a álbum', icon: IconAddTo, onClick: () => setModal('add') },
    { key: 'move', label: 'Mover de pasta', icon: IconMove, onClick: () => setModal('move') },
    { key: 'date', label: 'Mudar data', icon: IconCalendar, onClick: () => setModal('date') },
    ...(album ? [{ key: 'out', label: 'Tirar do álbum', icon: IconClose,
      onClick: () => actions.remove(ids, album.id, album.name).then(selection.clear, () => {}) }] : []),
    { key: 'trash', label: 'Apagar', icon: IconTrash, danger: true, onClick: trash },
  ];

  const header = selection.active && (
    <SelectionBars count={selection.ids.size} onCancel={selection.clear}
      onAll={() => selection.selectAll(photos)} actions={selectionActions} />
  );

  return (
    <Layout {...layout} header={header || undefined}>
      {top}
      {photos.length ? <PhotoGrid photos={photos} selection={selection} onOpen={open} /> : empty}
      {modal === 'move' && <MovePhotosModal ids={ids} onDone={selection.clear} onClose={() => setModal(null)} />}
      {modal === 'date' && (
        <PhotoDateModal ids={ids} takenAt={photos.find((p) => p.id === ids[0])?.takenAt} onDone={selection.clear} onClose={() => setModal(null)} />
      )}
      {modal === 'add' && <AddToAlbumModal ids={ids} onDone={selection.clear} onClose={() => setModal(null)} />}
    </Layout>
  );
}
