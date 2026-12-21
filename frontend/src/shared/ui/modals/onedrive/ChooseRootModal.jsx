// Escolher a pasta mãe: navega pelas pastas do OneDrive e usa a que estiver aberta.
// Usado por: pages/onedrive/OneDrive.jsx

import { useEffect, useState } from 'react';
import { api } from '../../../../api/client';
import { IconChevronLeft, IconChevronRight, IconFolder } from '../../../components/icons';
import ModalBase from '../ModalBase';

/** current: pasta mãe de agora ("Pessoal/Fotos"); onChoose(path): troca e fecha. */
export default function ChooseRootModal({ current, onChoose, onClose }) {
  const [path, setPath] = useState(current);
  const [folders, setFolders] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    setFolders(null);
    api.get(`onedrive/folders?path=${encodeURIComponent(path)}`)
      .then((list) => alive && setFolders(list))
      .catch((err) => alive && setError(err.message));
    return () => { alive = false; };
  }, [path]);

  const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await onChoose(path);
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <ModalBase title="Pasta mãe" onClose={onClose} onSubmit={submit}
      footer={(
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn primary" disabled={busy || !path || path === current}>Usar esta pasta</button>
        </>
      )}>
      <p className="hint">Fotos que ficarem dentro da pasta nova mantêm favoritas e álbuns; as de fora saem do app. No OneDrive nada muda.</p>
      <p className="root-path mono">{path || 'OneDrive'}</p>
      <div className="tree">
        {path && (
          <button type="button" className="tree-row" onClick={() => setPath(parent)}>
            <IconChevronLeft size={18} aria-hidden="true" /><span className="name">Voltar</span>
          </button>
        )}
        {!folders ? <p className="state">Carregando…</p> : folders.length ? folders.map((f) => (
          <button key={f.path} type="button" className="tree-row" onClick={() => setPath(f.path)}>
            <IconFolder size={18} className="folder-icon" aria-hidden="true" />
            <span className="name">{f.name}</span>
            <IconChevronRight size={18} className="muted" aria-hidden="true" />
          </button>
        )) : <p className="state">Sem subpastas</p>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </ModalBase>
  );
}
