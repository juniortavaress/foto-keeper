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

// Perto da borda de cima ou de baixo = reordenar; no meio = soltar dentro
const EDGE = 0.28;
// axis 'y' (lista) olha em cima/embaixo; 'x' (grade) esquerda/direita. Sem "soltar dentro", a metade decide.
const edgeOf = (e, axis, into) => {
  const r = e.currentTarget.getBoundingClientRect();
  const t = axis === 'x' ? (e.clientX - r.left) / (r.width || 1) : (e.clientY - r.top) / (r.height || 1);
  if (!into) return t < 0.5 ? 'before' : 'after';
  return t < EDGE ? 'before' : t > 1 - EDGE ? 'after' : null;
};

/**
 * Faz do elemento um alvo: { over, edge, props }. onDrop(ids) recebe cartões soltos (sem o próprio alvo);
 * onPhotos(ids) fotos; onReorder(ids, 'before' | 'after') quando o cartão cai na borda do alvo; axis: 'y' lista, 'x' grade.
 */
export default function useNodeDrop(onDrop, selfId, onPhotos, onReorder, axis = 'y') {
  const [over, setOver] = useState(false);
  const [edge, setEdge] = useState(null);
  if (!onDrop && !onPhotos && !onReorder) return { over: false, edge: null, props: {} };
  const cards = (e) => e.dataTransfer.types.includes(DRAG_TYPE);
  const accepts = (e) => ((onDrop || onReorder) && cards(e)) || (onPhotos && e.dataTransfer.types.includes(PHOTOS_TYPE));
  const cardEdge = (e) => (onReorder && cards(e) ? edgeOf(e, axis, Boolean(onDrop)) : null);
  const leave = () => { setOver(false); setEdge(null); };
  return {
    over,
    edge,
    props: {
      onDragOver: (e) => {
        if (!accepts(e)) return;
        e.preventDefault();
        const at = cardEdge(e);
        setEdge(at);
        setOver(!at);
      },
      onDragLeave: leave,
      onDrop: (e) => {
        const at = cardEdge(e);
        leave();
        if (!accepts(e)) return;
        e.preventDefault();
        const photos = onPhotos && e.dataTransfer.getData(PHOTOS_TYPE);
        if (photos) { onPhotos(JSON.parse(photos)); return; }
        const ids = JSON.parse(e.dataTransfer.getData(DRAG_TYPE) || '[]').filter((id) => id !== selfId);
        if (!ids.length) return;
        if (at) onReorder(ids, at);
        else onDrop(ids);
      },
    },
  };
}
