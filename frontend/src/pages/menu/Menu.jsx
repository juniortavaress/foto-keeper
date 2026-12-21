// Aba Menu: tudo numa tela só. OneDrive (abre a conexão e a importação), Lixeira, tema e sair.
// Usado por: app/App.jsx

import { Link } from 'react-router-dom';
import { useData } from '../../api/store';
import { useAuth } from '../../shared/auth/AuthContext';
import Layout from '../../shared/components/layout/Layout';
import { IconChevronRight } from '../../shared/components/icons';
import { useTheme } from '../../shared/theme/ThemeContext';

const THEMES = [['dark', 'Escuro'], ['light', 'Claro'], ['system', 'Do sistema']];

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
  const { logout } = useAuth();

  const onedriveHint = !status ? '' : status.connected
    ? `Conectado${status.owner ? ` como ${status.owner}` : ''} · importar e ver o histórico`
    : 'Não conectado · toque para conectar';

  return (
    <Layout title="Menu" narrow>
      <section className="settings-group">
        <p className="label">Fotos</p>
        <ul className="list">
          <Row to="/menu/onedrive" label="OneDrive" hint={onedriveHint} />
          <Row to="/menu/lixeira" label="Lixeira" hint="Fotos apagadas (ficam 30 dias no OneDrive)" meta={trash?.length} />
        </ul>
      </section>
      <section className="settings-group">
        <p className="label">Aparência</p>
        <div className="segmented" role="group" aria-label="Tema">
          {THEMES.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={choice === id} onClick={() => setChoice(id)}>{label}</button>
          ))}
        </div>
        <p className="page-note muted-note">Tamanho da grade: faça o gesto de pinça nas fotos.</p>
      </section>
      <section className="settings-group">
        <ul className="list">
          <li><button type="button" onClick={logout}><span className="grow">Sair do app</span></button></li>
        </ul>
      </section>
    </Layout>
  );
}
