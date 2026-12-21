// Histórico das mudanças que o app fez no OneDrive, numa janela.
// Usado por: pages/onedrive/OneDrive.jsx

import EmptyState from '../../../components/feedback/EmptyState';
import { IconCloud } from '../../../components/icons';
import ModalBase from '../ModalBase';

const whenText = (iso) => new Date(iso).toLocaleString('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** changes: [{ id, summary, createdAt }], mais nova primeiro. */
export default function HistoryModal({ changes, onClose }) {
  return (
    <ModalBase title="Histórico" onClose={onClose}
      footer={<button type="button" className="btn" onClick={onClose}>Fechar</button>}>
      {changes.length ? (
        <ul className="changes-list history-list">
          {changes.map((c) => (
            <li key={c.id} className="change-item">
              <p>{c.summary}</p>
              <span className="mono">{whenText(c.createdAt)}</span>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={IconCloud} title="Nenhuma mudança ainda" subtitle="O que você criar, mover ou apagar por aqui aparece nesta lista." />}
    </ModalBase>
  );
}
