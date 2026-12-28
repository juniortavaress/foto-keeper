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
    <form className="account-form" onSubmit={submit}>
      <label htmlFor="nome" className="label">Nome</label>
      <input id="nome" className="input" autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      <label className="label">E-mail</label>
      <p className="account-email">{user.email}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" className="btn small" disabled={!name.trim() || name.trim() === user.name}>Salvar nome</button>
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
    <form className="account-form" onSubmit={submit}>
      <label htmlFor="senha-atual" className="label">Senha atual</label>
      <input id="senha-atual" type="password" className="input" autoComplete="current-password" value={form.current} onChange={set('current')} />
      <label htmlFor="senha-nova" className="label">Senha nova</label>
      <input id="senha-nova" type="password" className="input" autoComplete="new-password" value={form.next} onChange={set('next')} />
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" className="btn small" aria-busy={busy} disabled={busy || !form.current || !form.next}>Trocar senha</button>
    </form>
  );
}

export default function Account() {
  return (
    <Layout title="Conta" crumbs={[{ to: '/menu', label: 'Menu' }]} small>
      <NameForm />
      <p className="section-label label">Senha</p>
      <PasswordForm />
    </Layout>
  );
}
