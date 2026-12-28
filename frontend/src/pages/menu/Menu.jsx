// Aba Menu: uma lista só com Conta, OneDrive (conexão e importação), Lixeira, tema, miniaturas no aparelho e sair.
// Usado por: app/App.jsx

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { useData } from '../../api/store';
import { useAuth } from '../../shared/auth/AuthContext';
import Layout from '../../shared/components/layout/Layout';
import { IconChevronRight, IconDownload, IconMoon, IconSun, IconSystem, IconTrash } from '../../shared/components/icons';
import { useTheme } from '../../shared/theme/ThemeContext';
import PopoverMenu from '../../shared/ui/popover/PopoverMenu';
import { useToast } from '../../shared/ui/toast/ToastProvider';
import {
  clearThumbs, downloadThumbs, favoritesUsage, formatBytes, offlineAvailable, syncFavorites, thumbUsage,
} from '../../shared/utils/offlineCache';

const THEMES = [['dark', 'Escuro', IconMoon], ['light', 'Claro', IconSun], ['system', 'Do sistema', IconSystem]];

function Row({ to, label, hint, meta }) {
  return (
    <li>
      <Link to={to}>
        <span className="grow">{label}{hint && <small>{hint}</small>}</span>
        {meta ? <span className="mono">{meta}</span> : null}
        <IconChevronRight size={18} className="muted" aria-hidden="true" />
      </Link>
    </li>
  );
}

export default function Menu() {
  const { data: status } = useData('onedrive/status');
  const { data: trash } = useData('photos?view=trash');
  const { choice, setChoice } = useTheme();
  const { user, logout } = useAuth();
  const [themeMenu, setThemeMenu] = useState(false);
  const toast = useToast();
  const [thumbMenu, setThumbMenu] = useState(false);
  const [usage, setUsage] = useState(null); // { count, bytes } das miniaturas no aparelho
  const [favUsage, setFavUsage] = useState(null); // { count, bytes } das favoritas no aparelho
  const [favProgress, setFavProgress] = useState(null);
  const [progress, setProgress] = useState(null); // [feitas, total] enquanto baixa
  const abort = useRef(null);

  const refreshUsage = () => {
    thumbUsage().then(setUsage).catch(() => {});
    favoritesUsage().then(setFavUsage).catch(() => {});
  };
  useEffect(() => {
    refreshUsage();
    // Confere as favoritas mostrando o andamento (se já estiver tudo lá, termina na hora)
    syncFavorites((done, total) => setFavProgress(done < total ? [done, total] : null))
      .catch(() => {}).finally(() => { setFavProgress(null); refreshUsage(); });
    return () => abort.current?.abort(); // sair da tela para o download
  }, []);

  async function downloadAll() {
    if (!offlineAvailable()) { toast('Só funciona no app publicado (instalado ou aberto pelo site).'); return; }
    abort.current = new AbortController();
    try {
      const photos = await api.get('photos?view=all');
      let last = 0;
      const { failed } = await downloadThumbs(photos.map((p) => p.id), (done, total) => {
        setProgress([done, total]);
        // O número do aparelho sobe junto (a cada 3 s): parar mantém o que já baixou
        if (Date.now() - last > 3000) { last = Date.now(); refreshUsage(); }
      }, abort.current.signal);
      if (abort.current.signal.aborted) return;
      if (failed) toast(`${failed} miniaturas não vieram. Toque de novo para continuar de onde parou.`);
      else toast('Miniaturas guardadas no aparelho.');
    } catch {
      toast('Não foi possível baixar as miniaturas.');
    } finally {
      setProgress(null);
      refreshUsage();
    }
  }
  async function clearAll() {
    await clearThumbs();
    refreshUsage();
    toast('Miniaturas apagadas do aparelho.');
  }

  const thumbHint = progress
    ? `Baixando ${progress[0]} de ${progress[1]}…${usage ? ` · ${usage.count} já no aparelho` : ''}`
    : usage ? `${usage.count} fotos · ${formatBytes(usage.bytes)} no aparelho` : '';
  const favHint = !offlineAvailable() ? 'Só no app publicado'
    : favProgress ? `Baixando ${favProgress[0]} de ${favProgress[1]}…`
      : favUsage ? `${favUsage.count} fotos · ${formatBytes(favUsage.bytes)} · ficam no aparelho sozinhas` : '';
  const current = THEMES.find(([id]) => id === choice) || THEMES[2];

  const onedriveHint = !status ? '' : status.connected
    ? `Conectado${status.owner ? ` como ${status.owner}` : ''} · importar e ver o histórico`
    : 'Não conectado · toque para conectar';

  return (
    <Layout title="Menu">
      {/* Um bloco só: cada coisa é uma linha da mesma lista */}
      <ul className="list menu-list">
        <Row to="/menu/conta" label={user.name} hint={`${user.email} · nome e senha`} />
        <Row to="/menu/onedrive" label="OneDrive" hint={onedriveHint} />
        <Row to="/menu/lixeira" label="Lixeira" hint="Fotos apagadas (ficam 30 dias no OneDrive)" meta={trash?.length} />
        <li>
          <button type="button" onClick={() => setThemeMenu(true)} aria-haspopup="menu">
            <span className="grow">Tema<small>{current[1]}</small></span>
            <IconChevronRight size={18} className="muted" aria-hidden="true" />
          </button>
        </li>
        <li>
          <button type="button" onClick={() => setThumbMenu(true)} aria-haspopup="menu">
            <span className="grow">Miniaturas no aparelho<small>{thumbHint}</small></span>
            <IconChevronRight size={18} className="muted" aria-hidden="true" />
          </button>
        </li>
        <li>
          <Link to="/favoritas">
            <span className="grow">Favoritas no aparelho<small>{favHint}</small></span>
            <IconChevronRight size={18} className="muted" aria-hidden="true" />
          </Link>
        </li>
        <li><button type="button" className="danger" onClick={logout}><span className="grow">Sair do app</span></button></li>
      </ul>
      {themeMenu && (
        <PopoverMenu label="Tema" onClose={() => setThemeMenu(false)}
          items={THEMES.map(([id, label, icon]) => ({ label, icon, hint: id === choice ? 'Em uso' : undefined, onClick: () => setChoice(id) }))} />
      )}
      {thumbMenu && (
        <PopoverMenu label="Miniaturas no aparelho" onClose={() => setThumbMenu(false)}
          items={[
            progress
              ? { label: 'Parar o download', icon: IconDownload, onClick: () => abort.current?.abort() }
              : { label: 'Baixar todas', icon: IconDownload, hint: 'Para abrir a grade na hora e sem internet', onClick: downloadAll },
            { label: 'Apagar do aparelho', icon: IconTrash, hint: 'As fotos continuam no OneDrive', onClick: clearAll },
          ]} />
      )}
    </Layout>
  );
}
