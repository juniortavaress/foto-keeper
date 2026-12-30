// Estado vazio: ícone em cima, título, subtítulo opcional e uma ação (children).
// Usado por:
//   - pages/albums/Albums.jsx
//   - pages/duplicates/Duplicates.jsx
//   - pages/favorites/Favorites.jsx
//   - pages/folders/Folders.jsx
//   - pages/loose-photos/LoosePhotos.jsx
//   - pages/photos/Photos.jsx
//   - pages/trash/Trash.jsx
//   - shared/ui/modals/onedrive/HistoryModal.jsx

export default function EmptyState({ icon: Icon, title, subtitle, children }) {
  return (
    <div className="empty-state">
      <span className="empty-state-icon">
        <Icon size={32} strokeWidth={1.6} aria-hidden="true" />
      </span>
      <strong>{title}</strong>
      {subtitle && <p>{subtitle}</p>}
      {children}
    </div>
  );
}
