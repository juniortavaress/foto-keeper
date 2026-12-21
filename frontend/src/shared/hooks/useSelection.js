// Fotos selecionadas (modo seleção começa ao segurar uma foto e termina quando não sobra nenhuma).
// Usado por:
//   - pages/albums/Albums.jsx
//   - pages/trash/Trash.jsx
//   - shared/components/photos/PhotoBrowser.jsx

import { useCallback, useMemo, useState } from 'react';

export default function useSelection() {
  const [ids, setIds] = useState(() => new Set());

  const toggle = useCallback((photo) => {
    setIds((prev) => {
      const next = new Set(prev);
      if (next.has(photo.id)) next.delete(photo.id);
      else next.add(photo.id);
      return next;
    });
  }, []);

  const start = useCallback((photo) => setIds((prev) => new Set(prev).add(photo.id)), []);
  const clear = useCallback(() => setIds(new Set()), []);
  const selectAll = useCallback((photos) => setIds(new Set(photos.map((p) => p.id))), []);

  return useMemo(() => ({ ids, active: ids.size > 0, toggle, start, clear, selectAll }),
    [ids, toggle, start, clear, selectAll]);
}
