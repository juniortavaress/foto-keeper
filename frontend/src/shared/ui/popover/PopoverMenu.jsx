// Menu que abre no canto de cima (botão "+" ou "⋮"): itens com título e uma linha de explicação.
// Usado por:
//   - pages/albums/Albums.jsx
//   - pages/folders/Folders.jsx

import { useEffect } from 'react';
import { createPortal } from 'react-dom';

/** items: [{ label, hint, onClick, danger }]. Fecha no ESC, no toque fora e depois de escolher. */
export default function PopoverMenu({ label, items, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <>
      <div className="popover-backdrop" onClick={onClose} aria-hidden="true" />
      <div className="popover" role="menu" aria-label={label}>
        {items.map((item) => (
          <button key={item.label} type="button" role="menuitem" className={item.danger ? 'danger' : ''}
            onClick={() => { onClose(); item.onClick(); }}>
            <strong>{item.label}</strong>
            {item.hint && <span>{item.hint}</span>}
          </button>
        ))}
      </div>
    </>,
    document.body,
  );
}
