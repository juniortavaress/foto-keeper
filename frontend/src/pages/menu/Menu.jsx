// Aba Menu: uma lista só com Conta, OneDrive (conexão e importação), Lixeira, tema e sair.
// Usado por: app/App.jsx

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '../../api/store';
import { useAuth } from '../../shared/auth/AuthContext';
import Layout from '../../shared/components/layout/Layout';
import { IconChevronRight, IconMoon, IconSun, IconSystem } from '../../shared/components/icons';
import { useTheme } from '../../shared/theme/ThemeContext';
import PopoverMenu from '../../shared/ui/popover/PopoverMenu';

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
        <li><button type="button" className="danger" onClick={logout}><span className="grow">Sair do app</span></button></li>
      </ul>
      {themeMenu && (
        <PopoverMenu label="Tema" onClose={() => setThemeMenu(false)}
          items={THEMES.map(([id, label, icon]) => ({ label, icon, hint: id === choice ? 'Em uso' : undefined, onClick: () => setChoice(id) }))} />
      )}
    </Layout>
  );
}
