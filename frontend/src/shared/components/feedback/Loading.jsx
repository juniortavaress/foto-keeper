// Carregando (um anel girando) ou o aviso de erro ao carregar.
// Usado por:
//   - pages/albums/Albums.jsx
//   - pages/duplicates/Duplicates.jsx
//   - pages/favorites/Favorites.jsx
//   - pages/folders/Folders.jsx
//   - pages/loose-photos/LoosePhotos.jsx
//   - pages/onedrive/OneDrive.jsx
//   - pages/photos/Photos.jsx
//   - pages/trash/Trash.jsx
//   - pages/viewer/Viewer.jsx
//   - shared/components/library/TreePicker.jsx

export default function Loading({ error }) {
  if (error) return <p className="state" role="alert">Não foi possível carregar. Confira a conexão e tente de novo.</p>;
  return <div className="loading" role="status" aria-label="Carregando"><span /></div>;
}
