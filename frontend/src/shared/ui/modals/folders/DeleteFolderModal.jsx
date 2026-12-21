// Apagando uma pasta: mostra cada foto indo para a lixeira e só fecha quando termina (ou dá erro).
// Usado por: pages/folders/Folders.jsx

import { useEffect, useRef, useState } from 'react';
import { api } from '../../../../api/client';
import { photosText } from '../../../utils/photos';
import ModalBase from '../ModalBase';

/** folder: { id, name, contents }; onDone(ok): chamado ao terminar (true) ou ao fechar depois de erro (false). */
export default function DeleteFolderModal({ folder, onDone }) {
  const total = folder.contents?.photos || 0;
  const [state, setState] = useState({ pct: 0, step: '' });
  const [error, setError] = useState(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return undefined; // o StrictMode monta duas vezes no dev
    started.current = true;
    const opId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    const extra = folder.contents?.photos || folder.contents?.folders ? '&withPhotos=1' : '';
    // Pergunta o andamento ao backend enquanto ele apaga
    const timer = setInterval(() => {
      api.get(`folders/progress/${opId}`).then(setState, () => {});
    }, 400);
    api.del(`folders/${folder.id}?opId=${opId}${extra}`)
      .then(() => { setState({ pct: 100, step: 'pronto' }); onDone(true); })
      .catch((err) => setError(err.message))
      .finally(() => clearInterval(timer));
    return undefined;
  }, [folder, onDone]);

  const [n] = state.step.split('/');
  const label = error ? 'Não terminou'
    : state.step === 'pasta' || state.step === 'pronto' ? 'Apagando a pasta no OneDrive'
      : total ? `Foto ${n || 1} de ${total} para a lixeira` : 'Apagando a pasta no OneDrive';

  return (
    <ModalBase title={`Apagando "${folder.name}"`} onClose={error ? () => onDone(false) : undefined}
      footer={error ? <button type="button" className="btn block" onClick={() => onDone(false)}>Fechar</button> : null}>
      <p className="label">{label}</p>
      <div className="progress" role="progressbar" aria-valuenow={state.pct} aria-valuemin={0} aria-valuemax={100}>
        <i style={{ width: `${state.pct}%` }} />
      </div>
      {error
        ? <p className="error">{error} O que já foi para a lixeira continua lá.</p>
        : <p className="hint">{total ? `${photosText(total)} vão para a lixeira; dá para recuperar pelo Menu › Lixeira. ` : ''}Deixe o app aberto até terminar.</p>}
    </ModalBase>
  );
}
