// Aba Fotos: todas as fotos, da mais nova à mais antiga, por ano e dia, com filtro de ano. O + envia fotos do celular.
// Usado por: app/App.jsx

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '../../api/store';
import EmptyState from '../../shared/components/feedback/EmptyState';
import Loading from '../../shared/components/feedback/Loading';
import { IconImages, IconPlus } from '../../shared/components/icons';
import PhotoBrowser from '../../shared/components/photos/PhotoBrowser';
import Layout from '../../shared/components/layout/Layout';
import usePickPhotos from '../../shared/hooks/usePickPhotos';
import { yearOf } from '../../shared/utils/dates';

export default function Photos() {
  const { data: photos, error } = useData('photos?view=all');
  const upload = usePickPhotos();
  const [year, setYear] = useState(null); // null = todos os anos
  const actions = (
    <button type="button" className="icon-btn" onClick={upload.pick} aria-label="Enviar fotos" title="Enviar fotos">
      <IconPlus size={24} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );

  if (!photos) return <Layout title="Fotos" actions={actions}><Loading error={error} />{upload.element}</Layout>;
  // Anos que têm foto, do mais novo ao mais antigo (a lista já vem em ordem)
  const years = Array.isArray(photos) ? [...new Set(photos.map((p) => yearOf(p.takenAt)))] : [];
  const shown = year ? photos.filter((p) => yearOf(p.takenAt) === year) : photos;
  const filter = years.length > 1 && (
    <nav className="year-filter" aria-label="Filtrar por ano">
      {[null, ...years].map((y) => (
        <button key={y || 'all'} type="button" aria-pressed={year === y} onClick={() => setYear(y)}>{y || 'Todos'}</button>
      ))}
    </nav>
  );
  return (
    <>
      <PhotoBrowser layout={{ title: 'Fotos', actions }} photos={shown} top={filter}
        empty={(
          <EmptyState icon={IconImages} title="Nenhuma foto ainda" subtitle="Conecte o OneDrive e importe, ou envie fotos da galeria do celular.">
            <Link to="/menu/onedrive" className="btn primary">Conectar OneDrive</Link>
          </EmptyState>
        )} />
      {upload.element}
    </>
  );
}
