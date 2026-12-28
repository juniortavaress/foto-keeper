// Trocar a senha; os outros aparelhos saem da conta.
// Usado por: pages/account/Account.jsx

import { useRef, useState } from 'react';
import { api } from '../../../../api/client';
import { useToast } from '../../toast/ToastProvider';
import ModalBase from '../ModalBase';

export default function PasswordModal({ onClose }) {
  const toast = useToast();
  const [form, setForm] = useState({ current: '', next: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    if (form.next.length < 8) { setError('A senha nova precisa ter pelo menos 8 caracteres.'); return; }
    setBusy(true);
    setError('');
    try {
      await api.post('me/password', { current: form.current, new: form.next });
      toast('Senha trocada. Os outros aparelhos vão pedir login de novo.');
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <ModalBase title="Trocar a senha" onClose={onClose} onSubmit={submit} initialFocus={input}
      footer={<button type="submit" className="btn primary block" aria-busy={busy} disabled={busy || !form.current || !form.next}>Trocar senha</button>}>
      <p className="hint">Ao trocar, os outros aparelhos vão pedir login de novo.</p>
      <label htmlFor="senha-atual" className="label">Senha atual</label>
      <input id="senha-atual" ref={input} type="password" className="input" autoComplete="current-password" value={form.current} onChange={set('current')} />
      <label htmlFor="senha-nova" className="label">Senha nova</label>
      <input id="senha-nova" type="password" className="input" autoComplete="new-password" value={form.next} onChange={set('next')} />
      {error && <p className="error" role="alert">{error}</p>}
    </ModalBase>
  );
}
