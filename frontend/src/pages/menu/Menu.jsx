// Aba Menu: situação do OneDrive e atalhos (fora de álbum, OneDrive, lixeira, configurações).
// Usado por: app/App.jsx

import { Link } from 'react-router-dom';
import { useData } from '../../api/store';
import Layout from '../../shared/components/layout/Layout';
import { IconChevronRight } from '../../shared/components/icons';

export default function Menu() {
  const { data: status } = useData('onedrive/status');
  const { data: loose } = useData('photos?view=loose');
  const { data: trash } = useData('photos?view=trash');

  const items = [
    { to: '/menu/fora-de-album', label: 'Fotos fora de álbum', meta: loose?.length },
    { to: '/menu/onedrive', label: 'OneDrive' },
    { to: '/menu/lixeira', label: 'Lixeira', meta: trash?.length },
    { to: '/menu/configuracoes', label: 'Configurações' },
  ];

  return (
    <Layout title="Menu">
      <Link to="/menu/onedrive" className="status-card">
        <span className={`dot ${status?.connected ? 'ok' : ''}`} />
        <span className="grow">
          <strong>{status?.connected ? 'OneDrive conectado' : 'OneDrive não conectado'}</strong>
          <small>{status?.connected ? `O que você muda aqui muda lá${status.owner ? ` · ${status.owner}` : ''}` : 'Conecte para ver e organizar suas fotos'}</small>
        </span>
      </Link>
      <ul className="list">
        {items.map((i) => (
          <li key={i.to}>
            <Link to={i.to}>
              <span className="grow">{i.label}</span>
              {i.meta ? <span className="mono">{i.meta}</span> : null}
              <IconChevronRight size={18} className="muted" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </Layout>
  );
}
