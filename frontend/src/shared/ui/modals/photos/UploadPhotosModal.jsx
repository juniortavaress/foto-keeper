// Enviar fotos (ou uma pasta inteira) para uma pasta do OneDrive (e, se veio de um álbum, para ele também). Pula as repetidas.
// Usado por: shared/hooks/usePickPhotos.jsx

import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../../../api/client';
import { refresh, useData } from '../../../../api/store';
import { IconCheck } from '../../../components/icons';
import PickerHead from '../../../components/library/PickerHead';
import TreePicker from '../../../components/library/TreePicker';
import { useToast } from '../../toast/ToastProvider';
import { syncOffline } from '../../../utils/offlineCache';
import { photosText } from '../../../utils/photos';
import ModalBase from '../ModalBase';

const PREVIEW_MAX = 15;

// Subpastas do arquivo quando veio de "Enviar pasta" ("Viagem/Dia 1/foto.jpg" -> "Viagem/Dia 1")
const subPathOf = (file) => (file.webkitRelativePath || '').split('/').slice(0, -1).join('/');

// "2026 › Galeria" da pasta escolhida na árvore (null = pasta principal)
function pathOf(tree, id, trail = []) {
  if (id == null) return 'Pasta principal';
  for (const n of tree || []) {
    if (n.id === id) return [...trail, n.name].join(' › ');
    const found = pathOf(n.children, id, [...trail, n.name]);
    if (found !== 'Pasta principal') return found;
  }
  return 'Pasta principal';
}

/** files: File[] da galeria; folderId: pasta sugerida (null = principal); album: { id, name } opcional. */
export default function UploadPhotosModal({ files, folderId = null, album = null, onClose }) {
  const toast = useToast();
  const { data: tree } = useData('folders/tree');
  const [target, setTarget] = useState(folderId);
  const [status, setStatus] = useState(() => files.map(() => 'wait')); // wait | done | skipped | error
  const [sent, setSent] = useState(0); // bytes da foto atual já enviados
  const [phase, setPhase] = useState('send'); // send: indo para o app | cloud: o app subindo para o OneDrive
  const [cloud, setCloud] = useState(0); // % da subida para o OneDrive (o backend conta)
  const uploadId = useRef(null);
  const abort = useRef(null); // cancela o envio da foto atual
  const [cancelled, setCancelled] = useState(false);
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


  // Para onde está: a foto que está indo é interrompida e as próximas não vão
  function cancel() {
    setCancelled(true);
    abort.current?.abort();
  }

  async function start(e) {
    e.preventDefault();
    setRunning(true);
    const result = [...status];
    for (let i = 0; i < files.length; i += 1) {
      if (abort.current?.signal.aborted) break;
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
        abort.current = new AbortController();
        const r = await api.upload('photos/upload', form, (loaded, total) => {
          setSent(loaded);
          if (loaded >= total) setPhase('cloud'); // chegou no app; agora ele manda para o OneDrive
        }, abort.current.signal);
        result[i] = r.skipped ? 'skipped' : 'done';
      } catch (err) {
        if (err.status === 'aborted') break; // cancelado: o que já foi fica, o resto não vai
        result[i] = 'error';
        if (err.status === 401) break;
      }
      setStatus([...result]);
    }
    setRunning(false);
    setFinished(true);
    await refresh(() => true);
    syncOffline(); // as fotos novas entram no aparelho
  }

  const ok = status.filter((s) => s === 'done').length;
  const where = pathOf(tree, target);
  const doneTitle = ok ? `${photosText(ok)} ${ok === 1 ? 'enviada' : 'enviadas'}` : 'Nenhuma foto nova enviada';
  const thumbClass = (i) => (running && i === done ? 'now' : status[i] === 'wait' ? (running || finished ? 'wait' : '') : status[i]);

  return (
    <ModalBase className={finished ? 'upload-done' : ''} onClose={running ? undefined : onClose} onSubmit={start}
      title={finished ? doneTitle : folderName ? `Enviar a pasta "${folderName}"` : `Enviar ${photosText(files.length)}`}
      footer={finished
        ? <button type="button" className="btn primary block" onClick={onClose}>Pronto</button>
        : running
          ? <button type="button" className="btn block" disabled={cancelled} onClick={cancel}>{cancelled ? 'Cancelando…' : 'Cancelar'}</button>
          : <button type="submit" className="btn primary block">Enviar</button>}>
      {finished && (
        <>
          <span className="upload-done-icon" aria-hidden="true"><IconCheck size={28} strokeWidth={2.5} /></span>
          <p className="upload-done-where">em {where}</p>
        </>
      )}
      <div className="upload-thumbs" aria-hidden="true">
        {previews.map((url, i) => (
          <span key={url} className={thumbClass(i) || ''} style={{ backgroundImage: `url(${url})` }} />
        ))}
      </div>
      {running && current && (
        // Arquivo atual e o % do envio todo (cada foto vale 100/N), igual à barra; embaixo a etapa e a contagem
        <div className="upload-progress">
          <p className="upload-now">
            <span>{current.name}</span>
            <span className="mono">{Math.round(pct)}%</span>
          </p>
          <div className="progress" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${pct}%` }} />
          </div>
          <p className="upload-step">{phase === 'send' ? 'Indo para o app' : 'Salvando no OneDrive'} · foto {done + 1} de {files.length} · não feche o app</p>
        </div>
      )}
      {finished && cancelled && status.some((x) => x === 'wait') && (
        <p className="upload-step center">Envio cancelado: {photosText(status.filter((x) => x === 'wait').length)} não {status.filter((x) => x === 'wait').length === 1 ? 'foi' : 'foram'}</p>
      )}
      {finished && skipped > 0 && <p className="upload-step center">{skipped} já {skipped === 1 ? 'estava' : 'estavam'} na pasta e {skipped === 1 ? 'foi pulada' : 'foram puladas'}</p>}
      {finished && failed > 0 && <p className="error">{photosText(failed)} não {failed === 1 ? 'foi enviada' : 'foram enviadas'}. Confira se são fotos (JPG, PNG, WEBP ou GIF).</p>}
      {!running && !finished && (
        <>
          <PickerHead title="Para qual pasta" action="Nova pasta" onCreate={createFolder} />
          <TreePicker source="folders/tree" value={target} onChange={setTarget} root="Pasta principal" />
        </>
      )}
    </ModalBase>
  );
}
