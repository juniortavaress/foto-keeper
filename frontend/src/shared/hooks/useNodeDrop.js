// Arrastar e soltar de coleções, álbuns, pastas e fotos: o que é arrastado leva o id (ou os ids das fotos); o alvo recebe ao soltar.
// Usado por:
//   - pages/albums/components/NodeCard.jsx
//   - pages/folders/Folders.jsx
//   - shared/components/layout/Layout.jsx
//   - shared/components/photos/PhotoGrid.jsx

import { useState } from 'react';

const DRAG_TYPE = 'application/x-node-id';
const PHOTOS_TYPE = 'application/x-photo-ids';

/** Props para arrastar fotos: ids leva todas; a imagem que segue o mouse é uma pilha com a quantidade. */
export function photoDragProps(getIds, getUrls) {
  return {
    draggable: true,
    onDragStart: (e) => {
      const ids = getIds();
      e.dataTransfer.setData(PHOTOS_TYPE, JSON.stringify(ids));
      e.dataTransfer.effectAllowed = 'move';
      const ghost = document.createElement('div');
      ghost.className = 'drag-stack';
      getUrls().slice(0, 3).forEach((url) => {
        const img = document.createElement('img');
        img.src = url;
        ghost.appendChild(img);
      });
      const badge = document.createElement('b');
      badge.textContent = String(ids.length);
      ghost.appendChild(badge);
      document.body.appendChild(ghost);
      e.dataTransfer.setDragImage?.(ghost, 40, 40);
      setTimeout(() => ghost.remove(), 0); // o navegador já tirou a "foto" do elemento
    },
  };
}

/** Props para o elemento arrastado (vazio se não tiver id). */
export function dragProps(id) {
  if (!id) return {};
  return { draggable: true, onDragStart: (e) => e.dataTransfer.setData(DRAG_TYPE, String(id)) };
}

/** Faz do elemento um alvo: { over, props }. onPhotos(ids) recebe fotos soltas. Sem nenhum, props vazias. */
export default function useNodeDrop(onDrop, selfId, onPhotos) {
  const [over, setOver] = useState(false);
  if (!onDrop && !onPhotos) return { over: false, props: {} };
  const accepts = (e) => (onDrop && e.dataTransfer.types.includes(DRAG_TYPE)) || (onPhotos && e.dataTransfer.types.includes(PHOTOS_TYPE));
  return {
    over,
    props: {
      onDragOver: (e) => {
        if (!accepts(e)) return;
        e.preventDefault();
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e) => {
        setOver(false);
        if (!accepts(e)) return;
        e.preventDefault();
        const photos = onPhotos && e.dataTransfer.getData(PHOTOS_TYPE);
        if (photos) { onPhotos(JSON.parse(photos)); return; }
        const id = Number(e.dataTransfer.getData(DRAG_TYPE));
        if (id && id !== selfId) onDrop(id);
      },
    },
  };
}
