// Repetidas: grupos de fotos e vídeos que são o mesmo arquivo. Em cada grupo, toque nas cópias que ficam e aplique.
// Usado por: app/App.jsx

import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useData } from '../../api/store';
import EmptyState from '../../shared/components/feedback/EmptyState';
import Loading from '../../shared/components/feedback/Loading';
import { IconCheck, IconCopies, IconHeart, IconPlay } from '../../shared/components/icons';
import Layout from '../../shared/components/layout/Layout';
import { useConfirm } from '../../shared/confirm/ConfirmContext';
import usePhotoActions from '../../shared/hooks/usePhotoActions';
import { longDate } from '../../shared/utils/dates';
import { durationText, photosText, photoUrl } from '../../shared/utils/photos';

const sizeText = (bytes) => `${(bytes / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;

function statusText(keep, remove) {
  if (!keep) return 'Selecione a que quer manter';
  if (!remove) return `As ${keep} ficam`;
  return `${keep} ${keep > 1 ? 'ficam' : 'fica'}, ${remove} ${remove > 1 ? 'vão' : 'vai'} para a lixeira`;
}

function Group({ photos }) {
  const navigate = useNavigate();
  const location = useLocation();
  const confirm = useConfirm();
  const { resolveDuplicates } = usePhotoActions();
  // O servidor manda primeiro a cópia que ele sugere manter
  const [selected, setSelected] = useState(() => new Set([photos[0].id]));
  const [busy, setBusy] = useState(false);
  const ids = photos.map((p) => p.id);
  const keep = ids.filter((id) => selected.has(id));
  const remove = ids.filter((id) => !selected.has(id));

  const toggle = (id) => setSelected((old) => {
    const next = new Set(old);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  async function apply() {
    const ok = !remove.length || await confirm({
      title: `Apagar ${photosText(remove.length)}?`,
      message: 'O que não foi selecionado vai para a lixeira do OneDrive. A cópia que fica herda os álbuns e a favorita.',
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
          const on = keep.includes(p.id);
          return (
            <li key={p.id} className={keep.length && !on ? 'out' : ''}>
              <button type="button" className={`tile ${on ? 'on' : ''}`} aria-pressed={on} disabled={busy}
                aria-label={`Manter ${p.filename}`} onClick={() => toggle(p.id)}>
                <img src={photoUrl(p.id)} alt="" loading="lazy" decoding="async" />
                {p.video && <span className="video-badge"><IconPlay size={11} fill="currentColor" aria-hidden="true" />{durationText(p.duration)}</span>}
                {p.favorite && <IconHeart className="fav" size={16} fill="currentColor" aria-hidden="true" />}
                <span className="check">{on && <IconCheck size={13} strokeWidth={3.5} aria-hidden="true" />}</span>
              </button>
              <div className="dup-info">
                <strong>{p.filename}</strong>
                <span>{p.folder}</span>
                <span>{p.albums.length ? `Álbum: ${p.albums.join(', ')}` : 'Sem álbum'}</span>
                <button type="button" className="link-btn" aria-label={`Abrir ${p.filename}`}
                  onClick={() => navigate(`/foto/${p.id}`, { state: { ids, background: location } })}>Abrir</button>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="dup-foot">
        <span aria-live="polite">{statusText(keep.length, remove.length)}</span>
        <button type="button" className="btn small primary" disabled={busy || !keep.length} aria-busy={busy} onClick={apply}>Aplicar</button>
      </div>
    </section>
  );
}

export default function Duplicates() {
  const { data: groups, error } = useData('photos/duplicates');
  return (
    <Layout title="Repetidas" crumbs={[{ to: '/menu', label: 'Menu' }]} small>
      {!groups ? <Loading error={error} /> : groups.length ? (
        <>
          <p className="page-note">Arquivos exatamente iguais. Selecione as cópias que quer manter e toque em Aplicar.</p>
          {/* Mudou o grupo (cópia nova ou apagada): começa a escolha de novo */}
          {groups.map(({ photos }) => <Group key={photos.map((p) => p.id).join('-')} photos={photos} />)}
        </>
      ) : <EmptyState icon={IconCopies} title="Nenhuma repetida" subtitle="Não há fotos ou vídeos iguais." />}
    </Layout>
  );
}
