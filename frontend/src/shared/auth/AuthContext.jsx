// Sessão de quem usa o app: cada conta vê só as próprias fotos; sem login aparece a tela `signedOut`.
// Usado por:
//   - app/Providers.jsx
//   - pages/account/Account.jsx
//   - pages/auth/login/Login.jsx
//   - pages/auth/register/Register.jsx
//   - pages/menu/Menu.jsx

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { resetCache } from '../../api/store';
import { useToast } from '../ui/toast/ToastProvider';

const AuthCtx = createContext({ user: null, ready: false });

export const useAuth = () => useContext(AuthCtx);

/** signedOut: o que mostrar sem login (as telas de entrar e criar conta). */
export function AuthProvider({ signedOut, children }) {
  const toast = useToast();
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    api.get('me').then((r) => setUser(r.user)).catch(() => {}).finally(() => setReady(true));
    const expired = () => {
      setUser(null);
      resetCache();
      toast('Sua sessão expirou. Entre de novo.');
    };
    window.addEventListener('auth:expired', expired);
    return () => window.removeEventListener('auth:expired', expired);
  }, [toast]);

  // Tira a tela de abertura (index.html) quando o servidor responde
  useEffect(() => {
    const splash = ready && document.getElementById('splash');
    if (!splash) return;
    splash.classList.add('gone');
    setTimeout(() => splash.remove(), 300);
  }, [ready]);

  const auth = useMemo(() => {
    const enter = (r) => { resetCache(); setUser(r.user); };
    return {
      user,
      ready,
      login: async (email, password) => enter(await api.post('login', { email, password })),
      register: async (name, email, password) => enter(await api.post('register', { name, email, password })),
      logout: async () => {
        await api.post('logout');
        setUser(null);
        resetCache();
      },
      setUser,
    };
  }, [user, ready]);

  return (
    <AuthCtx.Provider value={auth}>
      {ready && (user ? children : signedOut)}
    </AuthCtx.Provider>
  );
}
