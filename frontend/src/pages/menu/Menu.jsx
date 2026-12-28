// Aba Menu: uma lista só com Conta, OneDrive (conexão e importação), Lixeira, tema, miniaturas no aparelho e sair.
// Usado por: app/App.jsx

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '../../api/store';
import { useAuth } from '../../shared/auth/AuthContext';
import Layout from '../../shared/components/layout/Layout';
import { IconChevronRight, IconMoon, IconSun, IconSystem } from '../../shared/components/icons';
import { useConfirm } from '../../shared/confirm/ConfirmContext';
import { useTheme } from '../../shared/theme/ThemeContext';
import PopoverMenu from '../../shared/ui/popover/PopoverMenu';
import { useToast } from '../../shared/ui/toast/ToastProvider';
import {
  favoritesUsage, formatBytes, lastUsage, offlineAvailable, offlineOn, setOfflineOn, syncFavorites, thumbUsage, watchThumbDownload,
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

// Linha com chave liga/desliga: a linha toda alterna
function SwitchRow({ label, hint, checked, onToggle }) {
  return (
    <li>
      <button type="button" role="switch" aria-checked={checked} onClick={onToggle}>
        <span className="grow">{label}{hint && <small>{hint}</small>}</span>
        <span className="switch" aria-checked={checked} aria-hidden="true" />
      </button>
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
  const confirm = useConfirm();
  const [on, setOn] = useState(() => ({ thumbs: offlineOn('thumbs'), favorites: offlineOn('favorites') }));
  const [usage, setUsage] = useState(() => lastUsage('thumbs')); // { count, bytes } das miniaturas no aparelho
  const [favUsage, setFavUsage] = useState(() => lastUsage('favorites')); // { count, bytes } das favoritas no aparelho
  const [favProgress, setFavProgress] = useState(null);
  const [progress, setProgress] = useState(null); // [feitas, total] enquanto baixa

  const refreshUsage = () => {
    thumbUsage().then(setUsage).catch(() => {});
    favoritesUsage().then(setFavUsage).catch(() => {});
  };
  useEffect(() => {
    refreshUsage();
    // Confere as favoritas mostrando o andamento (se já estiver tudo lá, termina na hora)
    syncFavorites((done, total) => setFavProgress(done < total ? [done, total] : null))
      .catch(() => {}).finally(() => { setFavProgress(null); refreshUsage(); });
    // O download continua ao sair da tela; aqui só se acompanha
    let wasRunning = false;
    return watchThumbDownload((p) => {
      setProgress(p);
      if (wasRunning && !p) refreshUsage();
      wasRunning = !!p;
    });
  }, []);

  async function toggle(name) {
    if (!offlineAvailable()) { toast('Só funciona no app publicado (instalado ou aberto pelo site).'); return; }
    const value = !on[name];
    if (!value) {
      // Desligar apaga do aparelho: diz quanto sai e o que muda antes
      const u = name === 'thumbs' ? usage : favUsage;
      const ok = await confirm({
        title: name === 'thumbs' ? 'Desligar as miniaturas no aparelho?' : 'Desligar as favoritas no aparelho?',
        message: [
          u ? `${u.count} fotos (${formatBytes(u.bytes)}) saem do aparelho.` : 'O que está guardado sai do aparelho.',
          name === 'thumbs'
            ? 'A grade passa a carregar as miniaturas pela internet e, sem internet, fica vazia.'
            : 'As favoritas passam a abrir só com internet e demoram mais para ficar nítidas. Os álbuns com "Manter baixado" continuam.',
          'As fotos continuam no OneDrive e dá para ligar de novo quando quiser.',
        ].join(' '),
        confirmLabel: 'Desligar e apagar',
      });
      if (!ok) return;
    }
    setOn((o) => ({ ...o, [name]: value }));
    await setOfflineOn(name, value, toast).catch(() => {});
    if (name === 'favorites' && value) {
      // Ligou: mostra o andamento das que faltam
      await syncFavorites((done, total) => setFavProgress(done < total ? [done, total] : null)).catch(() => {});
      setFavProgress(null);
    }
    refreshUsage();
    if (!value) toast(name === 'thumbs' ? 'Miniaturas apagadas do aparelho.' : 'Favoritas apagadas do aparelho.');
  }

  const usageText = (u) => (u ? `${u.count} fotos · ${formatBytes(u.bytes)} no aparelho` : 'Contando o que está no aparelho…');
  const thumbHint = !offlineAvailable() ? 'Só no app publicado' : !on.thumbs ? 'Desligado · abre só com internet'
    : progress ? (progress[1] ? `Baixando ${progress[0]} de ${progress[1]}…` : 'Preparando…') : usageText(usage);
  const favHint = !offlineAvailable() ? 'Só no app publicado' : !on.favorites ? 'Desligado · abre só com internet'
    : favProgress ? `Baixando ${favProgress[0]} de ${favProgress[1]}…` : usageText(favUsage);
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
        <SwitchRow label="Miniaturas no aparelho" hint={thumbHint} checked={on.thumbs} onToggle={() => toggle('thumbs')} />
        <SwitchRow label="Favoritas no aparelho" hint={favHint} checked={on.favorites} onToggle={() => toggle('favorites')} />
        <li><button type="button" className="danger" onClick={logout}><span className="grow">Sair do app</span></button></li>
      </ul>
      {themeMenu && (
        <PopoverMenu label="Tema" onClose={() => setThemeMenu(false)}
          items={THEMES.map(([id, label, icon]) => ({ label, icon, hint: id === choice ? 'Em uso' : undefined, onClick: () => setChoice(id) }))} />
      )}
    </Layout>
  );
}
