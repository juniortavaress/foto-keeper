// Criar pasta, ou renomear e mudar de lugar uma pasta existente. Acontece no OneDrive na hora.
// Usado por: pages/folders/Folders.jsx

import { useRef, useState } from 'react';
import { api } from '../../../../api/client';
import { refresh } from '../../../../api/store';
import TreePicker from '../../../components/library/TreePicker';
import { useToast } from '../../toast/ToastProvider';
import ModalBase from '../ModalBase';

/** folder: { id, name, parentId } para editar; sem ele, cria dentro de parentId. */
export default function FolderModal({ folder, parentId = null, onClose }) {
  const toast = useToast();
  const [name, setName] = useState(folder?.name ?? '');
  const [parent, setParent] = useState(folder ? folder.parentId ?? null : parentId);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (folder) await api.patch(`folders/${folder.id}`, { name, parentId: parent });
      else await api.post('folders', { name, parentId: parent });
      await refresh(() => true);
      toast(folder ? 'Pasta atualizada' : `Pasta "${name.trim()}" criada`);
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  // Não dá para pôr uma pasta dentro dela mesma: some com ela e o que está dentro.
  const hide = folder ? (n) => n.id === folder.id : undefined;

  return (
    <ModalBase title={folder ? 'Editar pasta' : 'Nova pasta'} onClose={onClose} onSubmit={submit} initialFocus={input}
      footer={<button type="submit" className="btn primary block" disabled={busy || !name.trim()}>{folder ? 'Salvar' : 'Criar'}</button>}>
      <label htmlFor="folder-name" className="label">Nome</label>
      <input id="folder-name" ref={input} className="input" value={name} maxLength={255} autoComplete="off"
        onChange={(e) => setName(e.target.value)} />
      <p className="label">Dentro de</p>
      <TreePicker source="folders/tree" value={parent} onChange={setParent} root="Pasta principal" hide={hide} />
      <p className="note"><span className="mono">No OneDrive</span>{folder ? 'A pasta muda lá também, com tudo que tem dentro.' : 'A pasta é criada lá na hora.'}</p>
      {error && <p className="error" role="alert">{error}</p>}
    </ModalBase>
  );
}
