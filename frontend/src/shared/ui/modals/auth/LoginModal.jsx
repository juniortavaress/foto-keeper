// Tela de senha: aparece no lugar do app enquanto ninguém entrou (não dá para fechar).
// Usado por: shared/auth/AuthContext.jsx

import { useRef, useState } from 'react';
import { useAuth } from '../../../auth/AuthContext';
import ModalBase from '../ModalBase';

export default function LoginModal() {
  const { login } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(password);
    } catch (err) {
      setError(err.status === 0 ? 'Sem conexão com o servidor. Tente de novo.' : err.message);
      setBusy(false);
      input.current?.select();
    }
  }

  return (
    <ModalBase title="Foto Keeper" onSubmit={submit} initialFocus={input}
      footer={<button type="submit" className="btn primary" disabled={busy || !password}>Entrar</button>}>
      <p className="hint">Suas fotos ficam só com você. Digite a senha do app.</p>
      <label htmlFor="senha" className="label">Senha</label>
      <input id="senha" ref={input} type="password" autoComplete="current-password" className="input"
        value={password} onChange={(e) => setPassword(e.target.value)} />
      {error && <p className="error" role="alert">{error}</p>}
    </ModalBase>
  );
}
