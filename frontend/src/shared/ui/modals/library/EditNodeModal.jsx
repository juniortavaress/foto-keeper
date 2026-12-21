// Renomear uma coleção ou álbum e mudar de lugar (só no app).
// Usado por: pages/albums/Albums.jsx

import { useRef, useState } from 'react';
import { api } from '../../../../api/client';
import { refresh } from '../../../../api/store';
import TreePicker from '../../../components/library/TreePicker';
import { useToast } from '../../toast/ToastProvider';
import ModalBase from '../ModalBase';

/** node: { id, name, kind, parentId } */
export default function EditNodeModal({ node, onClose }) {
  const toast = useToast();
  const [name, setName] = useState(node.name);
  const [parent, setParent] = useState(node.parentId ?? null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.patch(`nodes/${node.id}`, { name, parentId: parent });
      await refresh(() => true);
      toast('Alterações salvas');
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  // Não dá para pôr uma coleção dentro dela mesma: some com ela e o que está dentro.
  const hide = (n) => n.kind !== 'collection' || n.id === node.id;

  return (
    <ModalBase title="Editar" onClose={onClose} onSubmit={submit} initialFocus={input}
      footer={(
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn primary" disabled={busy || !name.trim()}>Salvar</button>
        </>
      )}>
      <label htmlFor="edit-name" className="label">Nome</label>
      <input id="edit-name" ref={input} className="input" value={name} maxLength={120} autoComplete="off"
        onChange={(e) => setName(e.target.value)} />
      <p className="label">Fica dentro de</p>
      <TreePicker value={parent} onChange={setParent} root="Álbuns (início)" hide={hide} />
      {node.kind === 'album' && node.inOneDrive && <p className="note"><span className="mono">No OneDrive</span>O nome novo vale só aqui: a Microsoft não deixa o app renomear o álbum de lá.</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </ModalBase>
  );
}
