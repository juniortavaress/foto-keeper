// Aba Menu: situação do OneDrive e atalhos (fora de álbum, mudanças, lixeira, configurações).
// Usado por: app/App.jsx

import { Link } from 'react-router-dom';
import { useData } from '../../api/store';
import Layout from '../../shared/components/layout/Layout';
import { IconChevronRight } from '../../shared/components/icons';
import { plural } from '../../shared/utils/photos';

export default function Menu() {
  const { data: status } = useData('onedrive/status');
  const { data: loose } = useData('photos?view=loose');
  const { data: trash } = useData('photos?view=trash');
  const pending = status?.pending ?? 0;

  const items = [
    { to: '/menu/fora-de-album', label: 'Fotos fora de álbum', meta: loose?.length },
    { to: '/menu/onedrive', label: 'Mudanças para o OneDrive', meta: pending || undefined },
    { to: '/menu/lixeira', label: 'Lixeira', meta: trash?.length },
    { to: '/menu/configuracoes', label: 'Configurações' },
  ];

  return (
    <Layout title="Menu">
      <Link to="/menu/onedrive" className="status-card">
        <span className={`dot ${pending === 0 ? 'ok' : ''}`} />
        <span className="grow">
          <strong>{status?.connected ? 'OneDrive conectado' : 'OneDrive ainda não conectado'}</strong>
          <small>{pending ? `${plural(pending, 'mudança esperando', 'mudanças esperando')} para ir ao OneDrive` : 'Nada esperando para ir ao OneDrive'}</small>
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
