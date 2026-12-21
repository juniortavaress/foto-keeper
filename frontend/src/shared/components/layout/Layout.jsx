// Moldura das telas: cabeçalho (voltar, título, ações), trilha "Álbuns › 2026" e a barra de abas embaixo.
// Usado por:
//   - pages/albums/Albums.jsx
//   - pages/favorites/Favorites.jsx
//   - pages/folders/Folders.jsx
//   - pages/loose-photos/LoosePhotos.jsx
//   - pages/menu/Menu.jsx
//   - pages/onedrive/OneDrive.jsx
//   - pages/photos/Photos.jsx
//   - pages/trash/Trash.jsx
//   - shared/components/photos/PhotoBrowser.jsx

import { Link, NavLink, useNavigate } from 'react-router-dom';
import { IconAlbums, IconBack, IconFolder, IconHeart, IconImages, IconMenu } from '../icons';

const TAB_ICON = { size: 22, strokeWidth: 1.8, 'aria-hidden': true };

const TABS = [
  { to: '/', label: 'FOTOS', icon: IconImages, end: true },
  { to: '/albuns', label: 'ÁLBUNS', icon: IconAlbums },
  { to: '/pastas', label: 'PASTAS', icon: IconFolder },
  { to: '/favoritas', label: 'FAVORITAS', icon: IconHeart },
  { to: '/menu', label: 'MENU', icon: IconMenu },
];

function TabBar() {
  return (
    <nav className="tabbar" aria-label="Menu principal">
      {TABS.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end}>
          <Icon {...TAB_ICON} />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

/**
 * title, actions (botões à direita), back (caminho ou true = voltar uma tela),
 * crumbs ([{ to, label }]), small (título menor), tabs (barra de abas; padrão true),
 * header (troca o cabeçalho inteiro, ex.: barras da seleção), narrow (coluna estreita: telas de lista e ajustes).
 */
export default function Layout({ title, actions, back, crumbs, small, tabs = true, header, narrow, children }) {
  const navigate = useNavigate();
  const goBack = () => (typeof back === 'string' ? navigate(back) : navigate(-1));
  return (
    <div className={`shell ${tabs ? '' : 'no-tabs'} ${narrow ? 'narrow' : ''}`}>
      {header || (
        <>
          {/* A faixa ocupa a largura toda (fundo ao rolar); o conteúdo dela fica na mesma coluna da tela. */}
          <header className="top-band">
            <div className={`top ${back ? 'with-back' : ''} ${small ? 'small' : ''}`}>
              {back && (
                <button type="button" className="icon-btn" onClick={goBack} aria-label="Voltar">
                  <IconBack size={22} strokeWidth={1.8} aria-hidden="true" />
                </button>
              )}
              <h1>{title}</h1>
              {actions}
            </div>
          </header>
          {crumbs?.length > 0 && (
            <ol className="crumbs" aria-label="Onde você está">
              {crumbs.map((c) => <li key={c.to}><Link to={c.to}>{c.label}</Link></li>)}
            </ol>
          )}
        </>
      )}
      <main className="content page">{children}</main>
      {tabs && !header && <TabBar />}
    </div>
  );
}
