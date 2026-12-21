// Arrastar e soltar de coleções, álbuns e pastas: o que é arrastado leva o id; o alvo recebe o id ao soltar.
// Usado por:
//   - pages/albums/components/NodeCard.jsx
//   - pages/folders/Folders.jsx
//   - shared/components/layout/Layout.jsx

import { useState } from 'react';

const DRAG_TYPE = 'application/x-node-id';

/** Props para o elemento arrastado (vazio se não tiver id). */
export function dragProps(id) {
  if (!id) return {};
  return { draggable: true, onDragStart: (e) => e.dataTransfer.setData(DRAG_TYPE, String(id)) };
}

/** Faz do elemento um alvo: { over, props }. Sem onDrop, devolve props vazias. */
export default function useNodeDrop(onDrop, selfId) {
  const [over, setOver] = useState(false);
  if (!onDrop) return { over: false, props: {} };
  return {
    over,
    props: {
      onDragOver: (e) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (e) => {
        setOver(false);
        const id = Number(e.dataTransfer.getData(DRAG_TYPE));
        if (id && id !== selfId) onDrop(id);
      },
    },
  };
}
