// Casca única de todos os modais: fundo, folha que sobe de baixo, título, rodapé, ESC, toque fora, trava de rolagem e foco.
// Usado por:
//   - shared/ui/modals/auth/LoginModal.jsx
//   - shared/ui/modals/folders/DeleteFolderModal.jsx
//   - shared/ui/modals/folders/FolderModal.jsx
//   - shared/ui/modals/library/CreateNodeModal.jsx
//   - shared/ui/modals/library/EditNodeModal.jsx
//   - shared/ui/modals/library/MoveNodesModal.jsx
//   - shared/ui/modals/photos/AddToAlbumModal.jsx
//   - shared/ui/modals/photos/MovePhotosModal.jsx
//   - shared/ui/modals/photos/UploadPhotosModal.jsx
//   - shared/ui/modals/shared/ConfirmModal.jsx

import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

// How many ModalBase are open at once (a confirmation over another dialog): the page scroll is only
// released when the last one closes.
let openCount = 0;
let savedOverflow = '';

/**
 * Each modal only says what changes:
 *  - title:             heading
 *  - onClose:           ESC and a click outside call it; without it the modal cannot be dismissed (progress)
 *  - onSubmit:          the box becomes a <form>
 *  - footer:            the action buttons, side by side
 *  - initialFocus:      ref of the element focused on open (focus returns to where it was on close)
 *  - role, describedBy: 'alertdialog' for confirmations, id of the message
 *  - className, backdropClassName: size or look of this modal
 * Rendered on <body>: inside the page, an entrance animation would become the containing block of
 * `position: fixed` and push the dialog off-centre.
 */
export default function ModalBase({
  open = true,
  onClose,
  title,
  onSubmit,
  footer,
  initialFocus,
  role = 'dialog',
  describedBy,
  className = '',
  backdropClassName = '',
  children,
}) {
  const titleId = useId();
  const pressedOnBackdrop = useRef(false);
  const close = useRef(onClose); // latest onClose, so a new function each render does not re-run the effect
  useEffect(() => { close.current = onClose; });

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    if (openCount === 0) savedOverflow = document.body.style.overflow;
    openCount += 1;
    document.body.style.overflow = 'hidden';
    initialFocus?.current?.focus();
    const onKey = (e) => e.key === 'Escape' && close.current?.();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      openCount -= 1;
      if (openCount === 0) document.body.style.overflow = savedOverflow;
      previous?.focus?.();
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;

  // Close on a click outside, but not when a drag that started inside (selecting text) ends outside.
  const onMouseDown = (e) => { pressedOnBackdrop.current = e.target === e.currentTarget; };
  const onMouseUp = (e) => {
    if (pressedOnBackdrop.current && e.target === e.currentTarget) close.current?.();
    pressedOnBackdrop.current = false;
  };

  const Box = onSubmit ? 'form' : 'div';
  return createPortal(
    <div className={`modal-backdrop ${backdropClassName}`} onMouseDown={onMouseDown} onMouseUp={onMouseUp}>
      <Box className={`modal ${className}`} role={role} aria-modal="true" aria-labelledby={titleId}
        aria-describedby={describedBy} onSubmit={onSubmit}>
        <h2 id={titleId}>{title}</h2>
        {children}
        {footer && <div className="modal-actions">{footer}</div>}
      </Box>
    </div>,
    document.body,
  );
}
