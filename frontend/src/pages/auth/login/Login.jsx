// Entrar com e-mail e senha. Sem conta, o link leva a "Criar conta".
// Usado por: app/SignedOutRoutes.jsx

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../shared/auth/AuthContext';
import AuthShell from '../../../shared/components/layout/AuthShell';

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(email, password);
    } catch (err) {
      setError(err.status === 0 ? 'Sem conexão com o servidor. Tente de novo.' : err.message);
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Entrar" subtitle="Suas fotos, do seu jeito." onSubmit={submit}
      footer={<>Ainda não tem conta? <Link to="/criar-conta">Criar conta</Link></>}>
      <label htmlFor="email" className="label">E-mail</label>
      <input id="email" type="email" autoComplete="email" className="input" autoFocus
        value={email} onChange={(e) => setEmail(e.target.value)} />
      <label htmlFor="senha" className="label">Senha</label>
      <input id="senha" type="password" autoComplete="current-password" className="input"
        value={password} onChange={(e) => setPassword(e.target.value)} />
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" className="btn primary block" aria-busy={busy} disabled={busy || !email || !password}>Entrar</button>
    </AuthShell>
  );
}
