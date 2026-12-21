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

import { Link, NavLink } from 'react-router-dom';
import useNodeDrop from '../../hooks/useNodeDrop';
import { IconAlbums, IconFolder, IconHeart, IconImages, IconMenu } from '../icons';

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

// Item da trilha; com onDropNode também recebe um cartão arrastado (tirar da coleção).
function Crumb({ crumb }) {
  const drop = useNodeDrop(crumb.onDropNode, undefined, crumb.onDropPhotos);
  return <li><Link to={crumb.to} className={drop.over ? 'drop-over' : ''} {...drop.props}>{crumb.label}</Link></li>;
}

/**
 * title, actions (botões à direita),
 * crumbs ([{ to, label, onDropNode, onDropPhotos }]: a trilha em cima do título; tocar nela volta, no lugar de uma seta), small (título menor), tabs (barra de abas; padrão true),
 * header (troca o cabeçalho inteiro, ex.: barras da seleção), narrow (coluna estreita: telas de lista e ajustes).
 */
export default function Layout({ title, actions, crumbs, small, tabs = true, header, narrow, children }) {
  return (
    <div className={`shell ${tabs ? '' : 'no-tabs'} ${narrow ? 'narrow' : ''}`}>
      {header || (
        <>
          {/* A faixa ocupa a largura toda (fundo ao rolar); o conteúdo dela fica na mesma coluna da tela. */}
          <header className="top-band">
            <div className={`top ${small ? 'small' : ''}`}>
              <div className="top-title">
                {crumbs?.length > 0 && (
                  <ol className="crumbs" aria-label="Onde você está">
                    {crumbs.map((c) => <Crumb key={c.to} crumb={c} />)}
                  </ol>
                )}
                <h1>{title}</h1>
              </div>
              {actions}
            </div>
          </header>
        </>
      )}
      <main className="content page">{children}</main>
      {tabs && !header && <TabBar />}
    </div>
  );
}
