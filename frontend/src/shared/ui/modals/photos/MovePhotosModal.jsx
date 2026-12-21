// Mover (o arquivo troca de pasta) ou Adicionar a (a foto fica onde está e entra em outro álbum).
// Usado por:
//   - pages/viewer/Viewer.jsx
//   - shared/components/photos/PhotoBrowser.jsx

import { useState } from 'react';
import { useData } from '../../../../api/store';
import TreePicker from '../../../components/library/TreePicker';
import usePhotoActions from '../../../hooks/usePhotoActions';
import { photosText } from '../../../utils/photos';
import ModalBase from '../ModalBase';

function findName(nodes, id) {
  for (const n of nodes || []) {
    if (n.id === id) return n.name;
    const inside = findName(n.children, id);
    if (inside) return inside;
  }
  return null;
}

/** ids: fotos escolhidas; mode: 'move' | 'add'; fromName: álbum atual (para explicar o que acontece). */
export default function MovePhotosModal({ ids, mode: initialMode = 'move', fromName, onDone, onClose }) {
  const actions = usePhotoActions();
  const { data: tree } = useData('nodes/tree');
  const [mode, setMode] = useState(initialMode);
  const [target, setTarget] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const name = target ? findName(tree, target) : null;
  const count = photosText(ids.length);

  const allow = (n) => {
    if (n.kind === 'collection') return 'COLEÇÃO';
    if (mode === 'move' && n.kind === 'virtual') return 'SÓ ÁLBUM · USE ADICIONAR';
    return true;
  };

  async function submit(e) {
    e.preventDefault();
    if (!target) return;
    setBusy(true);
    try {
      await (mode === 'move' ? actions.move(ids, target, name) : actions.add(ids, target, name));
      onDone?.();
      onClose();
    } catch {
      setBusy(false);
    }
  }

  const explain = mode === 'move'
    ? `${ids.length === 1 ? 'A foto sai' : `As ${ids.length} saem`}${fromName ? ` de ${fromName}` : ' de onde estão'} e vão para o álbum escolhido. No OneDrive, os arquivos mudam de pasta e de álbum.`
    : `${ids.length === 1 ? 'A foto continua' : 'Continuam'} onde ${ids.length === 1 ? 'está' : 'estão'} e ${ids.length === 1 ? 'aparece' : 'aparecem'} também no álbum escolhido. Nenhum arquivo muda de lugar.`;

  return (
    <ModalBase title={mode === 'move' ? `Mover ${count}` : `Adicionar ${count}`} onClose={onClose} onSubmit={submit}
      footer={(
        <button type="submit" className="btn primary block" disabled={!target || busy}>
          {name ? `${mode === 'move' ? 'Mover para' : 'Adicionar a'} ${name}` : 'Escolha um álbum'}
        </button>
      )}>
      <div className="segmented" role="tablist" aria-label="O que fazer">
        <button type="button" role="tab" aria-selected={mode === 'move'} onClick={() => { setMode('move'); setTarget(undefined); }}>Mover</button>
        <button type="button" role="tab" aria-selected={mode === 'add'} onClick={() => setMode('add')}>Adicionar a</button>
      </div>
      <p className="hint">{explain}</p>
      <p className="label">Para onde</p>
      <TreePicker value={target} onChange={setTarget} allow={allow} />
    </ModalBase>
  );
}
