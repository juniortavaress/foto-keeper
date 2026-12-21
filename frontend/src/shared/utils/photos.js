// Endereço dos arquivos de uma foto e textos com plural ("1 foto", "3 fotos").
// Usado por:
//   - pages/albums/components/NodeCard.jsx
//   - pages/menu/Menu.jsx
//   - pages/trash/Trash.jsx
//   - pages/viewer/Viewer.jsx
//   - shared/components/photos/PhotoBrowser.jsx
//   - shared/components/photos/PhotoGrid.jsx
//   - shared/hooks/usePhotoActions.js
//   - shared/ui/modals/photos/MovePhotosModal.jsx
//   - shared/ui/modals/photos/UploadPhotosModal.jsx

/** size: 'thumb' (grade), 'large' (tela cheia) ou 'original' (o arquivo que vai para o OneDrive). */
export const photoUrl = (id, size = 'thumb') => `/api/photos/${id}/${size}`;

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export const photosText = (n) => plural(n, 'foto', 'fotos');

export const KIND_LABEL = { collection: 'Coleção', album: 'Álbum', virtual: 'Álbum só de fotos' };
