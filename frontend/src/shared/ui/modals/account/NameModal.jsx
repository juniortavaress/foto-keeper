// Trocar o nome que aparece no app.
// Usado por: pages/account/Account.jsx

import { useRef, useState } from 'react';
import { api } from '../../../../api/client';
import { useAuth } from '../../../auth/AuthContext';
import { useToast } from '../../toast/ToastProvider';
import ModalBase from '../ModalBase';

export default function NameModal({ onClose }) {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      setUser(await api.patch('me', { name }));
      toast('Nome salvo');
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <ModalBase title="Nome" onClose={onClose} onSubmit={submit} initialFocus={input}
      footer={<button type="submit" className="btn primary block" aria-busy={busy} disabled={busy || !name.trim() || name.trim() === user.name}>Salvar nome</button>}>
      <label htmlFor="nome" className="label">Como você quer ser chamado</label>
      <input id="nome" ref={input} className="input" autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      {error && <p className="error" role="alert">{error}</p>}
    </ModalBase>
  );
}
