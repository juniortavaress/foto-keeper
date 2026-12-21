// Sessão do dono: a galeria é privada, então sem login só aparece a tela de senha.
// Usado por:
//   - app/Providers.jsx
//   - pages/settings/Settings.jsx
//   - shared/ui/modals/auth/LoginModal.jsx

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { resetCache } from '../../api/store';
import { useToast } from '../ui/toast/ToastProvider';
import LoginModal from '../ui/modals/auth/LoginModal';

const AuthCtx = createContext({ loggedIn: false, ready: false });

export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const toast = useToast();
  const [loggedIn, setLoggedIn] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    api.get('me').then((r) => setLoggedIn(r.loggedIn)).catch(() => {}).finally(() => setReady(true));
    const expired = () => {
      setLoggedIn(false);
      toast('Sua sessão expirou. Entre de novo.');
    };
    window.addEventListener('auth:expired', expired);
    return () => window.removeEventListener('auth:expired', expired);
  }, [toast]);

  const auth = useMemo(() => ({
    loggedIn,
    ready,
    login: async (password) => {
      await api.post('login', { password });
      setLoggedIn(true);
    },
    logout: async () => {
      await api.post('logout');
      setLoggedIn(false);
      resetCache();
    },
  }), [loggedIn, ready]);

  return (
    <AuthCtx.Provider value={auth}>
      {ready && (loggedIn ? children : <LoginModal />)}
    </AuthCtx.Provider>
  );
}
