// Criar coleção (só no app) ou álbum (vai para os álbuns do OneDrive), escolhendo onde fica.
// Usado por: pages/albums/Albums.jsx

import { useRef, useState } from 'react';
import { api } from '../../../../api/client';
import { refresh } from '../../../../api/store';
import TreePicker from '../../../components/library/TreePicker';
import { useToast } from '../../toast/ToastProvider';
import ModalBase from '../ModalBase';

const KINDS = [
  { id: 'collection', label: 'Coleção', hint: 'Agrupa álbuns e outras coleções. Ex.: 2026, Viagens.' },
  { id: 'album', label: 'Álbum', hint: 'Junta fotos de qualquer pasta. Ex.: Peri, Comidas.' },
];

function onedriveNote(kind, name) {
  const n = name.trim() || '…';
  if (kind === 'collection') return 'Nada. Coleção existe só aqui no app.';
  return `O álbum "${n}" aparece lá quando ganhar a primeira foto. Nenhum arquivo muda de pasta.`;
}

/** kind e parentId iniciais; onCreated(node) depois de criar. */
export default function CreateNodeModal({ kind: initialKind = 'album', parentId = null, onCreated, onClose }) {
  const toast = useToast();
  const [kind, setKind] = useState(initialKind);
  const [name, setName] = useState('');
  const [parent, setParent] = useState(parentId);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const node = await api.post('nodes', { name, kind, parentId: parent });
      await refresh(() => true);
      toast(`${KINDS.find((k) => k.id === kind).label} "${node.name}" ${kind === 'collection' ? 'criada' : 'criado'}`);
      onCreated?.(node);
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <ModalBase title="Criar" onClose={onClose} onSubmit={submit} initialFocus={input}
      footer={<button type="submit" className="btn primary block" disabled={busy || !name.trim()}>Criar</button>}>
      <div className="kind-list" role="group" aria-label="O que criar">
        {KINDS.map((k) => (
          <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>
            <strong>{k.label}</strong>
            <span>{k.hint}</span>
          </button>
        ))}
      </div>
      <label htmlFor="node-name" className="label">Nome</label>
      <input id="node-name" ref={input} className="input" value={name} maxLength={120} autoComplete="off"
        onChange={(e) => setName(e.target.value)} />
      <p className="label">Dentro de</p>
      <TreePicker value={parent} onChange={setParent} root="Álbuns (início)"
        allow={(n) => (n.kind === 'collection' ? true : 'ÁLBUM')} hide={(n) => n.kind !== 'collection'} />
      <p className="note"><span className="mono">No OneDrive</span>{onedriveNote(kind, name)}</p>
      {error && <p className="error" role="alert">{error}</p>}
    </ModalBase>
  );
}
