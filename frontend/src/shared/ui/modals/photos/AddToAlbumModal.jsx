// Adicionar fotos a um álbum do app (e ao álbum dele no OneDrive). Nenhum arquivo muda de pasta.
// Usado por:
//   - pages/viewer/Viewer.jsx
//   - shared/components/photos/PhotoBrowser.jsx

import { useState } from 'react';
import { useData } from '../../../../api/store';
import TreePicker from '../../../components/library/TreePicker';
import usePhotoActions from '../../../hooks/usePhotoActions';
import { findName } from '../../../utils/tree';
import { photosText } from '../../../utils/photos';
import ModalBase from '../ModalBase';

export default function AddToAlbumModal({ ids, onDone, onClose }) {
  const actions = usePhotoActions();
  const { data: tree } = useData('nodes/tree');
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const name = target ? findName(tree, target) : null;

  async function submit(e) {
    e.preventDefault();
    if (!target) return;
    setBusy(true);
    try {
      await actions.add(ids, target, name);
      onDone?.();
      onClose();
    } catch {
      setBusy(false);
    }
  }

  return (
    <ModalBase title={`Adicionar ${photosText(ids.length)}`} onClose={onClose} onSubmit={submit}
      footer={(
        <button type="submit" className="btn primary block" disabled={!target || busy}>
          {name ? `Adicionar a ${name}` : 'Escolha um álbum'}
        </button>
      )}>
      <p className="hint">A foto entra no álbum aqui e no OneDrive. O arquivo continua na pasta dele.</p>
      <p className="label">Qual álbum</p>
      <TreePicker value={target} onChange={setTarget} allow={(n) => (n.kind === 'album' ? true : 'COLEÇÃO')} />
    </ModalBase>
  );
}
