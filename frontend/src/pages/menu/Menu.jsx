// Aba Menu: uma lista só com Conta e ajustes, OneDrive (conexão e importação), Repetidas e Lixeira.
// Usado por: app/App.jsx

import { Link } from 'react-router-dom';
import { useData } from '../../api/store';
import { useAuth } from '../../shared/auth/AuthContext';
import Layout from '../../shared/components/layout/Layout';
import { IconChevronRight } from '../../shared/components/icons';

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
  const { data: duplicates } = useData('photos/duplicates');
  const { user } = useAuth();
  // Quantas sobram se ficar só uma de cada
  const extra = duplicates?.reduce((n, g) => n + g.photos.length - 1, 0);

  const onedriveHint = !status ? '' : status.connected
    ? `Conectado${status.owner ? ` como ${status.owner}` : ''} · importar e ver o histórico`
    : 'Não conectado · toque para conectar';

  return (
    <Layout title="Menu">
      {/* Um bloco só: cada coisa é uma linha da mesma lista */}
      <ul className="list menu-list">
        <Row to="/menu/conta" label={user.name} hint="Conta, tema e fotos no aparelho" />
        <Row to="/menu/onedrive" label="OneDrive" hint={onedriveHint} />
        <Row to="/menu/repetidas" label="Repetidas" hint="Fotos e vídeos iguais: escolha quais manter" meta={extra} />
        <Row to="/menu/lixeira" label="Lixeira" hint="Fotos apagadas (ficam 30 dias no OneDrive)" meta={trash?.length} />
      </ul>
    </Layout>
  );
}
