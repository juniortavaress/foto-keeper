// Conta e ajustes: quem está logado, nome, senha, tema e o que fica guardado no aparelho.
// Usado por: app/App.jsx

import { useState } from 'react';
import { useAuth } from '../../shared/auth/AuthContext';
import Layout from '../../shared/components/layout/Layout';
import { IconChevronRight } from '../../shared/components/icons';
import { useTheme } from '../../shared/theme/ThemeContext';
import Dropdown from '../../shared/ui/dropdown/Dropdown';
import NameModal from '../../shared/ui/modals/account/NameModal';
import PasswordModal from '../../shared/ui/modals/account/PasswordModal';
import DeviceSettings from './components/DeviceSettings';

function LinkRow({ label, hint, onClick }) {
  return (
    <button type="button" className="settings-row" onClick={onClick}>
      <span className="grow">{label}<small>{hint}</small></span>
      <IconChevronRight size={18} className="muted" aria-hidden="true" />
    </button>
  );
}

function Group({ id, title, children }) {
  return (
    <section className="settings-group" aria-labelledby={id}>
      <h2 id={id} className="settings-title">{title}</h2>
      <div className="settings-box">{children}</div>
    </section>
  );
}

export default function Account() {
  const { user, logout } = useAuth();
  const { choice, setChoice } = useTheme();
  const [modal, setModal] = useState(null); // 'name' | 'password'
  const initial = (user.name || user.email).trim()[0]?.toUpperCase();

  return (
    <Layout title="Conta e ajustes" crumbs={[{ to: '/menu', label: 'Menu' }]} small>
      <div className="account">
        {/* Quem está logado; no computador o Sair fica no canto do cartão */}
        <div className="account-profile">
          <span className="account-avatar" aria-hidden="true">{initial}</span>
          <div className="account-who">
            <strong>{user.name}</strong>
            <span>{user.email}</span>
          </div>
          <button type="button" className="btn small account-logout wide-only" onClick={logout}>Sair do app</button>
        </div>
        <div className="account-columns">
          <div className="account-column">
            <Group id="account-title" title="Conta">
              <LinkRow label="Nome" hint={user.name} onClick={() => setModal('name')} />
              <LinkRow label="Senha" hint="Trocar a senha" onClick={() => setModal('password')} />
            </Group>
            <Group id="theme-title" title="Aparência">
              <div className="settings-row">
                <label htmlFor="theme" className="grow">Tema<small>Claro, escuro ou o do aparelho</small></label>
                <Dropdown id="theme" value={choice} onChange={(e) => setChoice(e.target.value)}>
                  <option value="light">Claro</option>
                  <option value="dark">Escuro</option>
                  <option value="system">Do sistema</option>
                </Dropdown>
              </div>
            </Group>
          </div>
          <div className="account-column">
            <DeviceSettings />
          </div>
        </div>
        <div className="settings-box narrow-only">
          <button type="button" className="settings-row danger" onClick={logout}><span className="grow">Sair do app</span></button>
        </div>
      </div>
      {modal === 'name' && <NameModal onClose={() => setModal(null)} />}
      {modal === 'password' && <PasswordModal onClose={() => setModal(null)} />}
    </Layout>
  );
}
