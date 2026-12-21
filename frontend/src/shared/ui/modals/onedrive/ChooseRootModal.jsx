// Escolher a pasta mãe: navega pelas pastas do OneDrive e usa a que estiver aberta.
// Usado por: pages/onedrive/OneDrive.jsx

import { useEffect, useState } from 'react';
import { api } from '../../../../api/client';
import { IconChevronRight, IconFolder } from '../../../components/icons';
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

  // "Pessoal/Fotos" vira OneDrive › Pessoal › Fotos, cada parte clicável
  const parts = path ? path.split('/') : [];
  const crumbs = [{ name: 'OneDrive', path: '' }, ...parts.map((name, i) => ({ name, path: parts.slice(0, i + 1).join('/') }))];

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
          <button type="submit" className="btn primary" disabled={busy || !path || path === current}>{path ? `Usar "${parts[parts.length - 1]}"` : 'Usar esta pasta'}</button>
        </>
      )}>
      <p className="hint">Toque numa pasta para entrar nela. A que estiver aberta vira a pasta mãe.</p>
      <nav className="root-crumbs" aria-label="Caminho">
        {crumbs.map((c, i) => (
          <span key={c.path} className="crumb-part">
            {i > 0 && <span className="sep" aria-hidden="true">›</span>}
            <button type="button" onClick={() => setPath(c.path)}>{c.name}</button>
          </span>
        ))}
      </nav>
      <div className="tree">
        {!folders ? <p className="state">Carregando…</p> : folders.length ? folders.map((f) => (
          <button key={f.path} type="button" className="tree-row" onClick={() => setPath(f.path)}>
            <IconFolder size={18} className="folder-icon" aria-hidden="true" />
            <span className="name">{f.name}</span>
            <IconChevronRight size={18} className="muted" aria-hidden="true" />
          </button>
        )) : <p className="state">Sem subpastas</p>}
      </div>
      <p className="hint small">Fotos que ficarem dentro mantêm favoritas e álbuns; as de fora saem do app. No OneDrive nada muda.</p>
      {error && <p className="error" role="alert">{error}</p>}
    </ModalBase>
  );
}
