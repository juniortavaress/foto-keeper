// Criar conta: nome, e-mail e senha (mínimo 8). Já entra ao terminar.
// Usado por: app/SignedOutRoutes.jsx

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../shared/auth/AuthContext';
import AuthShell from '../../../shared/components/layout/AuthShell';

export default function Register() {
  const { register } = useAuth();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    if (form.password.length < 8) { setError('A senha precisa ter pelo menos 8 caracteres.'); return; }
    setBusy(true);
    setError('');
    try {
      await register(form.name, form.email, form.password);
    } catch (err) {
      setError(err.status === 0 ? 'Sem conexão com o servidor. Tente de novo.' : err.message);
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Criar conta" subtitle="Depois é só conectar o seu OneDrive." onSubmit={submit}
      footer={<>Já tem conta? <Link to="/">Entrar</Link></>}>
      <label htmlFor="nome" className="label">Nome</label>
      <input id="nome" autoComplete="name" className="input" autoFocus maxLength={80}
        value={form.name} onChange={set('name')} />
      <label htmlFor="email" className="label">E-mail</label>
      <input id="email" type="email" autoComplete="email" className="input" value={form.email} onChange={set('email')} />
      <label htmlFor="senha" className="label">Senha</label>
      <input id="senha" type="password" autoComplete="new-password" className="input"
        value={form.password} onChange={set('password')} />
      <p className="auth-hint">Pelo menos 8 caracteres.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" className="btn primary block" aria-busy={busy}
        disabled={busy || !form.name.trim() || !form.email || !form.password}>Criar conta</button>
    </AuthShell>
  );
}
