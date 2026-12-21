// Enviar fotos do celular para uma pasta do OneDrive (e, se veio de um álbum, para ele também). Pula as repetidas.
// Usado por: shared/hooks/usePickPhotos.jsx

import { useEffect, useMemo, useState } from 'react';
import { api } from '../../../../api/client';
import { refresh } from '../../../../api/store';
import TreePicker from '../../../components/library/TreePicker';
import { useToast } from '../../toast/ToastProvider';
import { photosText } from '../../../utils/photos';
import ModalBase from '../ModalBase';

const PREVIEW_MAX = 15;

/** files: File[] da galeria; folderId: pasta sugerida (null = principal); album: { id, name } opcional. */
export default function UploadPhotosModal({ files, folderId = null, album = null, onClose }) {
  const toast = useToast();
  const [target, setTarget] = useState(folderId);
  const [status, setStatus] = useState(() => files.map(() => 'wait')); // wait | done | skipped | error
  const [sent, setSent] = useState(0); // bytes da foto atual já enviados
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const previews = useMemo(() => files.slice(0, PREVIEW_MAX).map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const done = status.filter((s) => s !== 'wait').length;
  const skipped = status.filter((s) => s === 'skipped').length;
  const failed = status.filter((s) => s === 'error').length;
  const current = files[done];
  const pct = files.length ? ((done + (current ? sent / current.size : 0)) / files.length) * 100 : 0;

  async function start(e) {
    e.preventDefault();
    setRunning(true);
    const result = [...status];
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const form = new FormData();
      form.append('file', file, file.name);
      if (target) form.append('folderId', String(target));
      if (album) form.append('albumId', String(album.id));
      // Hora local do arquivo (para foto sem data no EXIF), no mesmo "relógio da câmera" do backend.
      form.append('lastModified', String(file.lastModified - new Date(file.lastModified).getTimezoneOffset() * 60000));
      setSent(0);
      try {
        const r = await api.upload('photos/upload', form, (loaded) => setSent(loaded));
        result[i] = r.skipped ? 'skipped' : 'done';
      } catch (err) {
        result[i] = 'error';
        if (err.status === 401) break;
      }
      setStatus([...result]);
    }
    setRunning(false);
    setFinished(true);
    await refresh(() => true);
    const ok = result.filter((s) => s === 'done').length;
    toast(ok ? `${photosText(ok)} ${ok === 1 ? 'enviada' : 'enviadas'}` : 'Nenhuma foto nova enviada');
  }

  return (
    <ModalBase title={`Enviar ${photosText(files.length)}`} onClose={running ? undefined : onClose} onSubmit={start}
      footer={finished
        ? <button type="button" className="btn primary block" onClick={onClose}>Pronto</button>
        : <button type="submit" className="btn primary block" disabled={running}>{running ? 'Enviando…' : 'Enviar'}</button>}>
      <div className="upload-thumbs" aria-hidden="true">
        {previews.map((url, i) => (
          <span key={url} className={status[i] === 'wait' ? '' : status[i]} style={{ backgroundImage: `url(${url})` }} />
        ))}
      </div>
      {(running || finished) ? (
        <>
          <p className="label">
            {finished ? 'Envio terminado' : `Enviando ${done + 1} de ${files.length}`}
          </p>
          <div className="progress" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${pct}%` }} />
          </div>
          {skipped > 0 && <p className="hint">{photosText(skipped)} já {skipped === 1 ? 'estava' : 'estavam'} na pasta (mesmo nome e tamanho) e {skipped === 1 ? 'foi pulada' : 'foram puladas'}.</p>}
          {failed > 0 && <p className="error">{photosText(failed)} não {failed === 1 ? 'foi enviada' : 'foram enviadas'}. Confira se são fotos (JPG, PNG, WEBP ou GIF).</p>}
          {running && <p className="hint">Deixe o app aberto até terminar.</p>}
        </>
      ) : (
        <>
          <p className="label">Para qual pasta</p>
          <TreePicker source="folders/tree" value={target} onChange={setTarget} root="Pasta principal" />
          <p className="hint">
            Os arquivos vão para essa pasta no OneDrive{album ? ` e entram no álbum "${album.name}"` : ''}. Fotos que já estão lá são puladas.
          </p>
        </>
      )}
    </ModalBase>
  );
}
