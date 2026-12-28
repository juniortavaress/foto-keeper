// Trocar a data de uma ou várias fotos. Em JPEG a data é gravada no arquivo do OneDrive.
// Usado por:
//   - pages/viewer/components/InfoSheet.jsx
//   - shared/components/photos/PhotoBrowser.jsx

import { useRef, useState } from 'react';
import { api } from '../../../../api/client';
import { refresh } from '../../../../api/store';
import { photosText } from '../../../utils/photos';
import { useToast } from '../../toast/ToastProvider';
import ModalBase from '../ModalBase';

const two = (n) => String(n).padStart(2, '0');

/** ids: fotos; takenAt: data atual da primeira ("2008-05-10T14:00:00"), para começar preenchido. */
export default function PhotoDateModal({ ids, takenAt, onDone, onClose }) {
  const toast = useToast();
  const first = useRef(null);
  const [y, mo, d, h, mi] = (takenAt || '').match(/\d+/g) || [];
  const [form, setForm] = useState({ day: d || '', month: mo || '', year: y || '', time: h ? `${h}:${mi}` : '12:00' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value.replace(/[^\d:]/g, '') });

  async function submit(e) {
    e.preventDefault();
    const [hh = '12', mm = '00'] = form.time.split(':');
    const iso = `${form.year}-${two(form.month)}-${two(form.day)}T${two(hh)}:${two(mm)}`;
    if (Number.isNaN(Date.parse(iso)) || form.year.length !== 4) {
      setError('Confira o dia, o mês e o ano.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { changed } = await api.post('photos/date', { ids, takenAt: iso });
      toast(changed === 1 ? 'Data trocada' : `Data trocada em ${photosText(changed)}`);
      onDone?.();
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    } finally {
      await refresh(() => true);
    }
  }

  return (
    <ModalBase title={ids.length === 1 ? 'Data da foto' : `Data de ${photosText(ids.length)}`} onClose={onClose} onSubmit={submit} initialFocus={first}
      footer={(
        <>
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn primary" aria-busy={busy} disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button>
        </>
      )}>
      <div className="date-fields">
        <label><span className="label">Dia</span>
          <input ref={first} className="input" inputMode="numeric" maxLength={2} value={form.day} onChange={set('day')} /></label>
        <label><span className="label">Mês</span>
          <input className="input" inputMode="numeric" maxLength={2} value={form.month} onChange={set('month')} /></label>
        <label className="wide"><span className="label">Ano</span>
          <input className="input" inputMode="numeric" maxLength={4} value={form.year} onChange={set('year')} /></label>
        <label className="wide"><span className="label">Hora</span>
          <input className="input" inputMode="numeric" maxLength={5} value={form.time} onChange={set('time')} /></label>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </ModalBase>
  );
}
