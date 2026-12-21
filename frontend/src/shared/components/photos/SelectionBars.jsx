// Barras do modo seleção: em cima "X · 3 selecionadas · Todas"; embaixo as ações.
// Usado por:
//   - pages/trash/Trash.jsx
//   - shared/components/photos/PhotoBrowser.jsx

import { IconClose } from '../icons';

const ICON = { size: 22, strokeWidth: 1.8, 'aria-hidden': true };

/** actions: [{ key, label, icon: Componente, onClick, danger }] */
export default function SelectionBars({ count, onCancel, onAll, actions }) {
  return (
    <>
      <div className="select-top">
        <button type="button" className="icon-btn" onClick={onCancel} aria-label="Sair da seleção">
          <IconClose {...ICON} />
        </button>
        <h1>{count === 1 ? '1 selecionada' : `${count} selecionadas`}</h1>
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
