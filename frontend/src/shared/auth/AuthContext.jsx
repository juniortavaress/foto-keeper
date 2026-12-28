// Sessão de quem usa o app: cada conta vê só as próprias fotos; sem login aparece a tela `signedOut`.
// Usado por:
//   - app/Providers.jsx
//   - pages/account/Account.jsx
//   - pages/auth/login/Login.jsx
//   - pages/auth/register/Register.jsx
//   - pages/menu/Menu.jsx
//   - shared/ui/modals/account/NameModal.jsx

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { getData, load, resetCache } from '../../api/store';
import { clearOffline, syncOffline } from '../utils/offlineCache';
import { photoUrl } from '../utils/photos';
import { clearPendingFavorites, flushFavorites } from '../utils/pendingFavorites';
import { useToast } from '../ui/toast/ToastProvider';

const AuthCtx = createContext({ user: null, ready: false });

export const useAuth = () => useContext(AuthCtx);

/** signedOut: o que mostrar sem login (as telas de entrar e criar conta). */
export function AuthProvider({ signedOut, children }) {
  const toast = useToast();
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Servidor dormindo (erro de rede, 502, 504) não é "sem login": tenta de novo por até ~2 min
    let stop = false;
    const load = (tries) => api.get('me')
      .then((r) => { if (!stop) { setUser(r.user); setReady(true); } })
      .catch((err) => {
        if (stop) return;
        if (err?.status === 401 || tries >= 40) setReady(true);
        else setTimeout(() => load(tries + 1), 3000);
      });
    load(0);
    const expired = () => {
      setUser(null);
      resetCache();
      clearOffline();
        clearPendingFavorites();
      toast('Sua sessão expirou. Entre de novo.');
    };
    window.addEventListener('auth:expired', expired);
    return () => { stop = true; window.removeEventListener('auth:expired', expired); };
  }, [toast]);

  // Logado: deixa as miniaturas e favoritas no aparelho (as chaves ligadas no Menu) em segundo plano
  // e tenta de novo ao voltar a internet ou ao voltar para o app (o que falhou sem rede baixa aí)
  useEffect(() => {
    if (!user) return undefined;
    // Primeiro manda as favoritas marcadas sem internet, depois baixa as que faltam
    const sync = () => {
      if (navigator.onLine) flushFavorites().catch(() => {}).then(() => syncOffline()).catch(() => {});
    };
    const onVisible = () => { if (document.visibilityState === 'visible') sync(); };
    sync();
    // A aba Álbuns já abre pronta: a lista e as capas (o navegador guarda as miniaturas no aparelho)
    load('nodes').then(() => {
      const d = getData('nodes');
      const covers = [...(d?.children || []).flatMap((n) => n.covers || []), ...(d?.loose?.covers || []).slice(0, 1)];
      covers.forEach((id) => { new Image().src = photoUrl(id); });
    }).catch(() => {});
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user]);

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
        clearOffline();
        clearPendingFavorites(); // são fotos pessoais: não ficam no aparelho depois de sair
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
