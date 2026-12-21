// Enviar fotos (ou uma pasta inteira) para uma pasta do OneDrive (e, se veio de um álbum, para ele também). Pula as repetidas.
// Usado por: shared/hooks/usePickPhotos.jsx

import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../../../api/client';
import { refresh } from '../../../../api/store';
import PickerHead from '../../../components/library/PickerHead';
import TreePicker from '../../../components/library/TreePicker';
import { useToast } from '../../toast/ToastProvider';
import { photosText } from '../../../utils/photos';
import ModalBase from '../ModalBase';

const PREVIEW_MAX = 15;

// Subpastas do arquivo quando veio de "Enviar pasta" ("Viagem/Dia 1/foto.jpg" -> "Viagem/Dia 1")
const subPathOf = (file) => (file.webkitRelativePath || '').split('/').slice(0, -1).join('/');

/** files: File[] da galeria; folderId: pasta sugerida (null = principal); album: { id, name } opcional. */
export default function UploadPhotosModal({ files, folderId = null, album = null, onClose }) {
  const toast = useToast();
  const [target, setTarget] = useState(folderId);
  const [status, setStatus] = useState(() => files.map(() => 'wait')); // wait | done | skipped | error
  const [sent, setSent] = useState(0); // bytes da foto atual já enviados
  const [phase, setPhase] = useState('send'); // send: indo para o app | cloud: o app subindo para o OneDrive
  const [cloud, setCloud] = useState(0); // % da subida para o OneDrive (o backend conta)
  const uploadId = useRef(null);
  const folderName = files[0]?.webkitRelativePath ? files[0].webkitRelativePath.split('/')[0] : null;
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const previews = useMemo(() => files.slice(0, PREVIEW_MAX).map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const done = status.filter((s) => s !== 'wait').length;
  const skipped = status.filter((s) => s === 'skipped').length;
  const failed = status.filter((s) => s === 'error').length;
  const current = files[done];
  // Cada foto: 30% na ida até o app e 70% na subida para o OneDrive (a parte mais demorada)
  const sendPct = current ? Math.round((sent / (current.size || 1)) * 100) : 0;
  const filePart = current ? (phase === 'send' ? 0.3 * (sendPct / 100) : 0.3 + 0.7 * (cloud / 100)) : 0;

  // Enquanto o app sobe a foto para o OneDrive, pergunta o % a ele
  useEffect(() => {
    if (!running || phase !== 'cloud') return undefined;
    const timer = setInterval(() => {
      api.get(`photos/upload/${uploadId.current}`).then((r) => setCloud(r.pct), () => {});
    }, 500);
    return () => clearInterval(timer);
  }, [running, phase, done]);
  const pct = files.length ? ((done + filePart) / files.length) * 100 : 0;

  // Pasta nova dentro da escolhida; já fica escolhida
  async function createFolder(name) {
    try {
      const folder = await api.post('folders', { name, parentId: target });
      await refresh((key) => key.startsWith('folders'));
      setTarget(folder.id);
    } catch (err) {
      toast(err.message);
      throw err;
    }
  }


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
      if (subPathOf(file)) form.append('subPath', subPathOf(file));
      uploadId.current = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
      form.append('uploadId', uploadId.current);
      // Hora local do arquivo (para foto sem data no EXIF), no mesmo "relógio da câmera" do backend.
      form.append('lastModified', String(file.lastModified - new Date(file.lastModified).getTimezoneOffset() * 60000));
      setSent(0);
      setCloud(0);
      setPhase('send');
      try {
        const r = await api.upload('photos/upload', form, (loaded, total) => {
          setSent(loaded);
          if (loaded >= total) setPhase('cloud'); // chegou no app; agora ele manda para o OneDrive
        });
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
    <ModalBase title={folderName ? `Enviar a pasta "${folderName}"` : `Enviar ${photosText(files.length)}`} onClose={running ? undefined : onClose} onSubmit={start}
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
            {finished ? 'Envio terminado' : `Foto ${done + 1} de ${files.length}`}
          </p>
          {running && current && (
            <p className="upload-now">
              <span>{current.name}</span>
              <span className="muted">{phase === 'send' ? `indo para o app ${sendPct}%` : `salvando no OneDrive ${cloud}%`}</span>
            </p>
          )}
          <div className="progress" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${pct}%` }} />
          </div>
          {skipped > 0 && <p className="hint">{photosText(skipped)} já {skipped === 1 ? 'estava' : 'estavam'} na pasta (mesmo nome e tamanho) e {skipped === 1 ? 'foi pulada' : 'foram puladas'}.</p>}
          {failed > 0 && <p className="error">{photosText(failed)} não {failed === 1 ? 'foi enviada' : 'foram enviadas'}. Confira se são fotos (JPG, PNG, WEBP ou GIF).</p>}
          {running && <p className="hint">Deixe o app aberto até terminar.</p>}
        </>
      ) : (
        <>
          <PickerHead title="Para qual pasta" action="Nova pasta" onCreate={createFolder} />
          <TreePicker source="folders/tree" value={target} onChange={setTarget} root="Pasta principal" />
          <p className="hint">
            {folderName ? `A pasta "${folderName}" e as subpastas dela são criadas dentro dessa` : 'Os arquivos vão para essa pasta'} no OneDrive{album ? ` e entram no álbum "${album.name}"` : ''}. Fotos que já estão lá são puladas.
          </p>
        </>
      )}
    </ModalBase>
  );
}
