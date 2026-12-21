// Barras do modo seleção: em cima "X · 3 selecionadas · Todas"; embaixo as ações.
// Usado por:
//   - pages/albums/Albums.jsx
//   - pages/trash/Trash.jsx
//   - shared/components/photos/PhotoBrowser.jsx

import { useEffect } from 'react';
import { IconClose } from '../icons';

const ICON = { size: 22, strokeWidth: 1.8, 'aria-hidden': true };

/** actions: [{ key, label, icon: Componente, onClick, danger }]; words: [singular, plural] do título */
export default function SelectionBars({ count, onCancel, onAll, actions, words = ['selecionada', 'selecionadas'] }) {
  // Esc sai da seleção (com um modal aberto, o Esc é dele)
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <>
      <div className="select-top">
        <button type="button" className="icon-btn" onClick={onCancel} aria-label="Sair da seleção">
          <IconClose {...ICON} />
        </button>
        <h1>{count === 1 ? `1 ${words[0]}` : `${count} ${words[1]}`}</h1>
        <button type="button" className="link-btn" onClick={onAll}>Todas</button>
      </div>
      <nav className="action-bar" aria-label="Ações das selecionadas">
        {actions.map(({ key, label, icon: Icon, onClick, danger }) => (
          <button key={key} type="button" className={danger ? 'danger' : ''} onClick={onClick}>
            <Icon {...ICON} />
            {label}
          </button>
        ))}
      </nav>
    </>
  );
}
