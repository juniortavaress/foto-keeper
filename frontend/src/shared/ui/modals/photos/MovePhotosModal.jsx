// Mover fotos para outra pasta do OneDrive (o arquivo muda de lugar; os álbuns da foto continuam iguais).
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

/** ids: fotos escolhidas. */
export default function MovePhotosModal({ ids, onDone, onClose }) {
  const actions = usePhotoActions();
  const { data: tree } = useData('folders/tree');
  const [target, setTarget] = useState(undefined); // undefined = nada escolhido; null = pasta principal
  const [busy, setBusy] = useState(false);
  const name = target === null ? 'a pasta principal' : target ? findName(tree, target) : null;

  async function submit(e) {
    e.preventDefault();
    if (target === undefined) return;
    setBusy(true);
    try {
      await actions.move(ids, target, name);
      onDone?.();
      onClose();
    } catch {
      setBusy(false);
    }
  }

  return (
    <ModalBase title={`Mover ${photosText(ids.length)}`} onClose={onClose} onSubmit={submit}
      footer={(
        <button type="submit" className="btn primary block" aria-busy={busy} disabled={target === undefined || busy}>
          {name ? `Mover para ${name}` : 'Escolha uma pasta'}
        </button>
      )}>
      <p className="hint">O arquivo muda de pasta no OneDrive. Os álbuns em que a foto está continuam iguais.</p>
      <p className="label">Para qual pasta</p>
      <TreePicker source="folders/tree" value={target} onChange={setTarget} root="Pasta principal" />
    </ModalBase>
  );
}
