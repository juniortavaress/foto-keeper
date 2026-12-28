// Mover coleções e álbuns selecionados para outra coleção (ou para o início). Só no app.
// Usado por: pages/albums/Albums.jsx

import { useState } from 'react';
import { api } from '../../../../api/client';
import { refresh } from '../../../../api/store';
import PickerHead from '../../../components/library/PickerHead';
import TreePicker from '../../../components/library/TreePicker';
import { useToast } from '../../toast/ToastProvider';
import ModalBase from '../ModalBase';

/** nodes: [{ id, name, kind }] selecionados; onDone: depois de mover. */
export default function MoveNodesModal({ nodes, onDone, onClose }) {
  const toast = useToast();
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ids = new Set(nodes.map((n) => n.id));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    let moved = 0;
    try {
      for (const n of nodes) {
        await api.patch(`nodes/${n.id}`, { parentId: target });
        moved += 1;
      }
      toast(`${moved === 1 ? '1 item movido' : `${moved} itens movidos`}`);
      onDone();
      onClose();
    } catch (err) {
      setError(moved ? `${moved} movidos; parou em um: ${err.message}` : err.message);
      setBusy(false);
    } finally {
      await refresh(() => true);
    }
  }

  // Coleção nova dentro da escolhida; já fica escolhida
  async function createCollection(name) {
    try {
      const created = await api.post('nodes', { name, kind: 'collection', parentId: target });
      await refresh((key) => key.startsWith('nodes'));
      setTarget(created.id);
    } catch (err) {
      setError(err.message);
      throw err;
    }
  }

  // Só coleções recebem; as selecionadas (e o que tem dentro delas) não podem ser destino
  const hide = (n) => n.kind !== 'collection' || ids.has(n.id);

  return (
    <ModalBase title={`Mover ${nodes.length === 1 ? `"${nodes[0].name}"` : `${nodes.length} itens`}`} onClose={onClose} onSubmit={submit}
      footer={(
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn primary" aria-busy={busy} disabled={busy}>Mover</button>
        </>
      )}>
      <PickerHead title="Para dentro de" action="Nova coleção" onCreate={createCollection} />
      <TreePicker value={target} onChange={setTarget} root="Álbuns (início)" hide={hide} />
      {error && <p className="error" role="alert">{error}</p>}
    </ModalBase>
  );
}
