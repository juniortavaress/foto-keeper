// Pergunta "tem certeza?" de qualquer lugar: `await confirm({ title, message, confirmLabel })` -> true se aceitar.
// Usado por:
//   - app/Providers.jsx
//   - pages/account/components/DeviceSettings.jsx
//   - pages/albums/Albums.jsx
//   - pages/duplicates/Duplicates.jsx
//   - pages/folders/Folders.jsx
//   - pages/onedrive/OneDrive.jsx
//   - pages/trash/Trash.jsx
//   - pages/viewer/Viewer.jsx
//   - shared/components/photos/PhotoBrowser.jsx

import { createContext, useCallback, useContext, useState } from 'react';
import ConfirmModal from '../ui/modals/shared/ConfirmModal';

const ConfirmCtx = createContext(async () => false);

export const useConfirm = () => useContext(ConfirmCtx);

export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null); // { options, resolve } while a confirmation is open

  const confirm = useCallback((options) => new Promise((resolve) => setDialog({ options, resolve })), []);
  const answer = useCallback((yes) => {
    setDialog((d) => {
      d?.resolve(yes);
      return null;
    });
  }, []);

  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      {dialog && <ConfirmModal {...dialog.options} onAnswer={answer} />}
    </ConfirmCtx.Provider>
  );
}
