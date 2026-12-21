// Busca numa árvore ({ id, name, children }) vinda de nodes/tree ou folders/tree.
// Usado por:
//   - shared/ui/modals/photos/AddToAlbumModal.jsx
//   - shared/ui/modals/photos/MovePhotosModal.jsx

/** Nome do item com esse id (ou null). */
export function findName(nodes, id) {
  for (const n of nodes || []) {
    if (n.id === id) return n.name;
    const inside = findName(n.children, id);
    if (inside) return inside;
  }
  return null;
}
