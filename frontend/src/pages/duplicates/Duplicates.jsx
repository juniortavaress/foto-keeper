// Repetidas: grupos de fotos e vídeos que são o mesmo arquivo. Em cada grupo, marca quais cópias ficam e quais saem.
// Usado por: app/App.jsx

import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useData } from '../../api/store';
import EmptyState from '../../shared/components/feedback/EmptyState';
import Loading from '../../shared/components/feedback/Loading';
import { IconCheck, IconCopies, IconHeart, IconPlay, IconTrash } from '../../shared/components/icons';
import Layout from '../../shared/components/layout/Layout';
import { useConfirm } from '../../shared/confirm/ConfirmContext';
import usePhotoActions from '../../shared/hooks/usePhotoActions';
import { longDate } from '../../shared/utils/dates';
import { durationText, photosText, photoUrl } from '../../shared/utils/photos';

const sizeText = (bytes) => `${(bytes / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;

function Group({ photos }) {
  const navigate = useNavigate();
  const location = useLocation();
  const confirm = useConfirm();
  const { resolveDuplicates } = usePhotoActions();
  const [busy, setBusy] = useState(false);
  // O servidor manda primeiro a cópia que ele sugere manter
  const [kept, setKept] = useState(() => new Set([photos[0].id]));
  const ids = photos.map((p) => p.id);
  const keep = ids.filter((id) => kept.has(id));
  const remove = ids.filter((id) => !kept.has(id));

  const toggle = (id) => setKept((old) => {
    const next = new Set(old);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  async function apply() {
    const ok = !remove.length || await confirm({
      title: `Apagar ${photosText(remove.length)}?`,
      message: 'Vai para a lixeira do OneDrive (30 dias para recuperar). A cópia que fica herda os álbuns e a favorita.',
      confirmLabel: 'Apagar',
    });
    if (!ok) return;
    setBusy(true);
    await resolveDuplicates(keep, remove).catch(() => {});
    setBusy(false);
  }

  return (
    <section className="dup-group" aria-label={`Cópias de ${photos[0].filename}`}>
      <p className="mono">{longDate(photos[0].takenAt)} · {sizeText(photos[0].size)} cada</p>
      <ul className="dup-copies">
        {photos.map((p) => {
          const stays = kept.has(p.id);
          const Icon = stays ? IconCheck : IconTrash;
          return (
            <li key={p.id} className={stays ? '' : 'out'}>
              <button type="button" className="tile" aria-label={`Abrir ${p.filename}`}
                onClick={() => navigate(`/foto/${p.id}`, { state: { ids, background: location } })}>
                <img src={photoUrl(p.id)} alt="" loading="lazy" decoding="async" />
                {p.video && <span className="video-badge"><IconPlay size={11} fill="currentColor" aria-hidden="true" />{durationText(p.duration)}</span>}
                {p.favorite && <IconHeart className="fav" size={16} fill="currentColor" aria-hidden="true" />}
              </button>
              <div className="dup-info">
                <strong>{p.filename}</strong>
                Pasta: {p.folder}<br />
                {p.albums.length ? `Álbuns: ${p.albums.join(', ')}` : 'Sem álbum'}
              </div>
              <button type="button" className="btn small" aria-pressed={stays} disabled={busy}
                aria-label={`${p.filename}: ${stays ? 'fica' : 'sai'}`} onClick={() => toggle(p.id)}>
                <Icon size={16} aria-hidden="true" />{stays ? 'Fica' : 'Sai'}
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn primary block" disabled={busy || !keep.length} aria-busy={busy} onClick={apply}>
        {!keep.length ? 'Escolha ao menos uma para ficar'
          : remove.length ? `Manter ${keep.length} e apagar ${remove.length}` : `Manter as ${keep.length}`}
      </button>
    </section>
  );
}

export default function Duplicates() {
  const { data: groups, error } = useData('photos/duplicates');
  return (
    <Layout title="Repetidas" crumbs={[{ to: '/menu', label: 'Menu' }]} small>
      {!groups ? <Loading error={error} /> : groups.length ? (
        <>
          <p className="page-note">Arquivos exatamente iguais. Toque em Fica ou Sai para escolher as cópias.</p>
          {/* Mudou o grupo (cópia nova ou apagada): começa a escolha de novo */}
          {groups.map(({ photos }) => <Group key={photos.map((p) => p.id).join('-')} photos={photos} />)}
        </>
      ) : <EmptyState icon={IconCopies} title="Nenhuma repetida" subtitle="Não há fotos ou vídeos iguais." />}
    </Layout>
  );
}
