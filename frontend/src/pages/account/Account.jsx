// Conta: nome, e-mail e trocar a senha (os outros aparelhos saem).
// Usado por: app/App.jsx

import { useState } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../shared/auth/AuthContext';
import Layout from '../../shared/components/layout/Layout';
import { useToast } from '../../shared/ui/toast/ToastProvider';

function NameForm() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setError('');
    try {
      setUser(await api.patch('me', { name }));
      toast('Nome salvo');
    } catch (err) { setError(err.message); }
  }

  return (
    <form className="account-card" onSubmit={submit}>
      <h2>Nome</h2>
      <p className="hint">Aparece no Menu.</p>
      <label htmlFor="nome" className="label">Como você quer ser chamado</label>
      <input id="nome" className="input" autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      {error && <p className="error" role="alert">{error}</p>}
      <div className="account-actions">
        <button type="submit" className="btn primary small" disabled={!name.trim() || name.trim() === user.name}>Salvar nome</button>
      </div>
    </form>
  );
}

function PasswordForm() {
  const toast = useToast();
  const [form, setForm] = useState({ current: '', next: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    if (form.next.length < 8) { setError('A senha nova precisa ter pelo menos 8 caracteres.'); return; }
    setBusy(true);
    setError('');
    try {
      await api.post('me/password', { current: form.current, new: form.next });
      setForm({ current: '', next: '' });
      toast('Senha trocada. Os outros aparelhos vão pedir login de novo.');
    } catch (err) { setError(err.message); }
    setBusy(false);
  }

  return (
    <form className="account-card" onSubmit={submit}>
      <h2>Senha</h2>
      <p className="hint">Ao trocar, os outros aparelhos vão pedir login de novo.</p>
      <label htmlFor="senha-atual" className="label">Senha atual</label>
      <input id="senha-atual" type="password" className="input" autoComplete="current-password" value={form.current} onChange={set('current')} />
      <label htmlFor="senha-nova" className="label">Senha nova</label>
      <input id="senha-nova" type="password" className="input" autoComplete="new-password" value={form.next} onChange={set('next')} />
      {error && <p className="error" role="alert">{error}</p>}
      <div className="account-actions">
        <button type="submit" className="btn primary small" aria-busy={busy} disabled={busy || !form.current || !form.next}>Trocar senha</button>
      </div>
    </form>
  );
}

// Quem está logado: a inicial em destaque, o nome e o e-mail
function Profile() {
  const { user } = useAuth();
  return (
    <div className="account-profile">
      <span className="account-avatar" aria-hidden="true">{(user.name || user.email).trim()[0]?.toUpperCase()}</span>
      <div className="account-who">
        <strong>{user.name}</strong>
        <span>{user.email}</span>
      </div>
    </div>
  );
}

export default function Account() {
  return (
    <Layout title="Conta" crumbs={[{ to: '/menu', label: 'Menu' }]} small>
      <div className="account">
        <Profile />
        <NameForm />
        <PasswordForm />
      </div>
    </Layout>
  );
}
