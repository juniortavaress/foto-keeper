// Arrastar e soltar de coleções, álbuns, pastas e fotos: o que é arrastado leva o id (ou os ids das fotos); o alvo recebe ao soltar.
// Usado por:
//   - pages/albums/components/NodeCard.jsx
//   - pages/folders/Folders.jsx
//   - shared/components/layout/Layout.jsx
//   - shared/components/photos/PhotoGrid.jsx

import { useState } from 'react';

const DRAG_TYPE = 'application/x-node-ids';
const PHOTOS_TYPE = 'application/x-photo-ids';

// Imagem que segue o mouse: pilha de até 3 capas com a quantidade
function setGhost(e, urls, count) {
  const ghost = document.createElement('div');
  ghost.className = 'drag-stack';
  urls.slice(0, 3).forEach((url) => {
    const img = document.createElement('img');
    img.src = url;
    ghost.appendChild(img);
  });
  const badge = document.createElement('b');
  badge.textContent = String(count);
  ghost.appendChild(badge);
  document.body.appendChild(ghost);
  e.dataTransfer.setDragImage?.(ghost, 40, 40);
  setTimeout(() => ghost.remove(), 0); // o navegador já tirou a "foto" do elemento
}

function dragOf(type, getIds, getUrls) {
  return {
    draggable: true,
    onDragStart: (e) => {
      const ids = getIds();
      e.dataTransfer.setData(type, JSON.stringify(ids));
      e.dataTransfer.effectAllowed = 'move';
      const urls = getUrls ? getUrls().filter(Boolean) : [];
      if (urls.length || ids.length > 1) setGhost(e, urls, ids.length);
    },
  };
}

/** Arrastar fotos: getIds() devolve todas que vão juntas; getUrls() as miniaturas da pilha. */
export const photoDragProps = (getIds, getUrls) => dragOf(PHOTOS_TYPE, getIds, getUrls);

/** Arrastar coleções, álbuns ou pastas: getIds() devolve os ids (as selecionadas vão juntas). */
export const dragProps = (getIds, getUrls) => dragOf(DRAG_TYPE, getIds, getUrls);

/** Faz do elemento um alvo: { over, props }. onDrop(ids) recebe cartões soltos (sem o próprio alvo); onPhotos(ids) fotos. */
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
        const ids = JSON.parse(e.dataTransfer.getData(DRAG_TYPE) || '[]').filter((id) => id !== selfId);
        if (ids.length) onDrop(ids);
      },
    },
  };
}
