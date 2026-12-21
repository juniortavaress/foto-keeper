// "Tem certeza?" no estilo do app, no lugar do confirm() do navegador.
// Usado por: shared/confirm/ConfirmContext.jsx

import { useId, useRef } from 'react';
import ModalBase from '../ModalBase';

export default function ConfirmModal({ title, message, confirmLabel = 'Apagar', danger = true, onAnswer }) {
  const cancel = useRef(null); // a escolha segura fica com o foco: Enter nunca apaga sem querer
  const messageId = useId();
  return (
    <ModalBase title={title} role="alertdialog" initialFocus={cancel}
      describedBy={message ? messageId : undefined} onClose={() => onAnswer(false)}
      footer={(
        <>
          <button ref={cancel} type="button" className="btn" onClick={() => onAnswer(false)}>Cancelar</button>
          <button type="button" className={`btn ${danger ? 'danger' : 'primary'}`} onClick={() => onAnswer(true)}>{confirmLabel}</button>
        </>
      )}>
      {message && <p id={messageId} className="hint">{message}</p>}
    </ModalBase>
  );
}
