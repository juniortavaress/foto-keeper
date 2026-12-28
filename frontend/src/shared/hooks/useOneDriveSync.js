// Traz o que mudou direto no OneDrive: ao abrir o app, ao voltar para a aba e a cada 2 minutos.
// Usado por: app/App.jsx

import { useEffect } from 'react';
import { api } from '../../api/client';
import { refresh } from '../../api/store';
import { syncOffline } from '../utils/offlineCache';

const EVERY_MS = 2 * 60 * 1000;

export default function useOneDriveSync() {
  useEffect(() => {
    let busy = false;
    async function sync() {
      if (busy || document.visibilityState === 'hidden') return;
      busy = true;
      try {
        const { changed } = await api.post('onedrive/sync');
        if (changed) { await refresh(() => true); syncOffline(); } // só quando algo mudou lá
      } catch {
        // sem conexão ou sem OneDrive: tenta de novo na próxima
      } finally {
        busy = false;
      }
    }
    sync();
    const timer = setInterval(sync, EVERY_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') sync(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
}
