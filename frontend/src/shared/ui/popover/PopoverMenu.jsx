// Menu que abre no canto de cima (botão "+" ou "⋮"): itens com título e uma linha de explicação.
// Usado por:
//   - pages/albums/Albums.jsx
//   - pages/folders/Folders.jsx
//   - pages/menu/Menu.jsx

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/** items: [{ label, hint, icon, onClick, danger, checked }]. Fecha no ESC, no toque fora e depois de escolher.
 * Com `checked` (true/false) o item vira chave liga/desliga e o menu fica aberto. */
export default function PopoverMenu({ label, items, onClose }) {
  // Abre colado no botão que foi tocado (ele ainda está com o foco)
  const [place] = useState(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return undefined;
    // A borda direita do menu fica na linha do ícone (o botão é maior que o desenho dele)
    const r = (el.querySelector('svg') || el).getBoundingClientRect();
    return { top: el.getBoundingClientRect().bottom + 6, right: Math.max(12, window.innerWidth - r.right) };
  });

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <>
      <div className="popover-backdrop" onClick={onClose} aria-hidden="true" />
      <div className="popover" style={place} role="menu" aria-label={label}>
        {items.map((item) => {
          const toggle = typeof item.checked === 'boolean';
          return (
            <button key={item.label} type="button" role={toggle ? 'menuitemcheckbox' : 'menuitem'} aria-checked={toggle ? item.checked : undefined}
              className={item.danger ? 'danger' : ''} onClick={() => { if (!toggle) onClose(); item.onClick(); }}>
              {item.icon && <item.icon size={18} strokeWidth={1.8} aria-hidden="true" />}
              <span className="popover-text">
                <strong>{item.label}</strong>
                {item.hint && <small>{item.hint}</small>}
              </span>
              {toggle && <span className="switch" aria-checked={item.checked} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </>,
    document.body,
  );
}
