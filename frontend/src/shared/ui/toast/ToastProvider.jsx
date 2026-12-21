// Aviso curto no rodape da tela (some sozinho em 4 s): `useToast()('mensagem')`.
// Usado por:
//   - app/Providers.jsx
//   - pages/albums/Albums.jsx
//   - pages/onedrive/OneDrive.jsx
//   - pages/viewer/Viewer.jsx
//   - shared/auth/AuthContext.jsx
//   - shared/hooks/usePhotoActions.js
//   - shared/ui/modals/library/CreateNodeModal.jsx
//   - shared/ui/modals/library/EditNodeModal.jsx
//   - shared/ui/modals/photos/UploadPhotosModal.jsx

import { createContext, useCallback, useContext, useRef, useState } from 'react';

const ToastCtx = createContext(() => {});

export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [message, setMessage] = useState('');
  const timer = useRef();

  const toast = useCallback((msg) => {
    setMessage(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(''), 4000);
  }, []);

  return (
    <ToastCtx.Provider value={toast}>
      {children}
      <div className="toast" role="status" aria-live="polite" hidden={!message}>
        {message}
      </div>
    </ToastCtx.Provider>
  );
}
