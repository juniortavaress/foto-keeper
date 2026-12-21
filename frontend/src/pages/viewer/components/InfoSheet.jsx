// Informações da foto (sobem de baixo): data, câmera, tamanho, álbuns, pasta no OneDrive.
// Usado por: pages/viewer/Viewer.jsx

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { IconCached, IconClose, IconEdit, IconCloudCheck, IconCloudOff } from '../../../shared/components/icons';
import PhotoDateModal from '../../../shared/ui/modals/photos/PhotoDateModal';
import { longDate, timeOf } from '../../../shared/utils/dates';

// "2,4 MB" ou, abaixo de 1 MB, "350 KB".
const fileSize = (bytes) => (bytes < 1024 * 1024
  ? `${Math.max(1, Math.round(bytes / 1024))} KB`
  : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`);

export default function InfoSheet({ photo, onClose }) {
  const [editing, setEditing] = useState(false);
  return (
    <section className="info-sheet" data-tooltip-bounds aria-label="Informações da foto" onClick={(e) => e.stopPropagation()}>
      <button type="button" className="icon-btn info-close" onClick={onClose} aria-label="Fechar" title="Fechar"><IconClose size={20} aria-hidden="true" /></button>
      <h2 className="info-date">{longDate(photo.takenAt)}
        <button type="button" className="icon-btn" onClick={() => setEditing(true)} aria-label="Mudar data" title="Mudar data"><IconEdit size={16} aria-hidden="true" /></button>
      </h2>
      <span className="mono muted">{timeOf(photo.takenAt)}</span>
      {editing && <PhotoDateModal ids={[photo.id]} takenAt={photo.takenAt} onClose={() => setEditing(false)} />}
      <dl>
        <div>
          <dt>Arquivo</dt>
          <dd>{photo.filename} · {photo.w} × {photo.h} · {fileSize(photo.size)}</dd>
        </div>
        {photo.camera && (
          <div>
            <dt>Câmera</dt>
            <dd>{photo.camera}</dd>
          </div>
        )}
        <div>
          <dt>Álbuns</dt>
          <dd>
            {photo.albums.length ? (
              <span className="chips">
                {photo.albums.map((a) => <Link key={a.id} to={`/albuns/${a.id}`}>{a.name}</Link>)}
              </span>
            ) : 'Sem álbum'}
          </dd>
        </div>
        <div>
          <dt>Pasta no OneDrive</dt>
          <dd><Link to={photo.folder.id ? `/pastas/${photo.folder.id}` : '/pastas'}>{photo.folder.path}</Link></dd>
        </div>
        <div>
          <dt>Onde está</dt>
          <dd className="where">
            <span title={photo.inOneDrive ? 'O arquivo está no OneDrive' : 'O arquivo não está no OneDrive'}>
              {photo.inOneDrive ? <IconCloudCheck size={16} aria-hidden="true" /> : <IconCloudOff size={16} aria-hidden="true" />}
              {photo.inOneDrive ? 'OneDrive' : 'Só no app'}
            </span>
            {photo.cached && (
              <span title="Cópia de tela guardada neste PC; sai depois de 1 h sem uso"><IconCached size={16} aria-hidden="true" />Neste PC</span>
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}
