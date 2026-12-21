// Configurações: tema (escuro, claro ou do celular), situação do OneDrive e sair.
// Usado por: app/App.jsx

import { Link } from 'react-router-dom';
import { useAuth } from '../../shared/auth/AuthContext';
import Layout from '../../shared/components/layout/Layout';
import { useTheme } from '../../shared/theme/ThemeContext';

const THEMES = [['dark', 'Escuro'], ['light', 'Claro'], ['system', 'Sistema']];

export default function Settings() {
  const { choice, setChoice } = useTheme();
  const { logout } = useAuth();
  return (
    <Layout title="Configurações" back="/menu" small tabs={false}>
      <section className="settings-group">
        <p className="label">Tema</p>
        <div className="segmented" role="group" aria-label="Tema">
          {THEMES.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={choice === id} onClick={() => setChoice(id)}>{label}</button>
          ))}
        </div>
      </section>
      <section className="settings-group">
        <p className="label">OneDrive</p>
        <p className="page-note">
          O app espelha o OneDrive: o que você muda aqui muda lá. As fotos moram lá; aqui ficam só as miniaturas.
        </p>
        <ul className="list">
          <li><Link to="/menu/onedrive"><span className="grow">Conexão e importação</span></Link></li>
        </ul>
      </section>
      <section className="settings-group">
        <p className="label">Tamanho da grade</p>
        <p className="page-note">Faça o gesto de pinça na grade de fotos: abrir os dedos aumenta, fechar diminui.</p>
      </section>
      <section className="settings-group">
        <ul className="list">
          <li><button type="button" onClick={logout}><span className="grow">Sair</span></button></li>
        </ul>
      </section>
    </Layout>
  );
}
