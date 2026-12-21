// Título de uma lista de destino com um "Nova ..." discreto ao lado; ao tocar, vira uma linha para digitar o nome.
// Usado por:
//   - shared/ui/modals/library/MoveNodesModal.jsx
//   - shared/ui/modals/photos/UploadPhotosModal.jsx

import { useState } from 'react';
import { IconCheck, IconClose, IconFolderPlus } from '../icons';

/** title: texto do título; action: "Nova pasta"; onCreate(name): cria (lança erro para manter aberto). */
export default function PickerHead({ title, action, onCreate }) {
  const [name, setName] = useState(null); // null = linha fechada
  const [busy, setBusy] = useState(false);

  async function create() {
    const clean = (name || '').trim();
    if (!clean) return;
    setBusy(true);
    try {
      await onCreate(clean);
      setName(null);
    } catch {
      // quem chamou já avisou o erro; a linha fica aberta para corrigir
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="picker-head">
        <p className="label">{title}</p>
        {name === null && (
          <button type="button" className="link-btn" onClick={() => setName('')}>
            <IconFolderPlus size={16} aria-hidden="true" /> {action}
          </button>
        )}
      </div>
      {name !== null && (
        <div className="new-folder-row">
          <IconFolderPlus size={20} aria-hidden="true" />
          <input autoFocus placeholder={`Nome da ${action.toLowerCase().replace(/^nova /, '')}`} aria-label={`Nome da ${action.toLowerCase()}`}
            value={name} maxLength={255}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); create(); }
              if (e.key === 'Escape') { e.stopPropagation(); setName(null); }
            }} />
          <button type="button" className="icon-btn" onClick={create} disabled={busy || !name.trim()} aria-label="Criar" title="Criar"><IconCheck size={18} aria-hidden="true" /></button>
          <button type="button" className="icon-btn" onClick={() => setName(null)} aria-label="Cancelar" title="Cancelar"><IconClose size={18} aria-hidden="true" /></button>
        </div>
      )}
    </>
  );
}
