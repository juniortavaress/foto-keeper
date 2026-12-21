// Aba Fotos: todas as fotos, da mais nova à mais antiga, separadas por dia. O + envia fotos do celular.
// Usado por: app/App.jsx

import { Link } from 'react-router-dom';
import { useData } from '../../api/store';
import EmptyState from '../../shared/components/feedback/EmptyState';
import Loading from '../../shared/components/feedback/Loading';
import { IconImages, IconPlus } from '../../shared/components/icons';
import PhotoBrowser from '../../shared/components/photos/PhotoBrowser';
import Layout from '../../shared/components/layout/Layout';
import usePickPhotos from '../../shared/hooks/usePickPhotos';

export default function Photos() {
  const { data: photos, error } = useData('photos?view=all');
  const upload = usePickPhotos();
  const actions = (
    <button type="button" className="icon-btn" onClick={upload.pick} aria-label="Enviar fotos" title="Enviar fotos">
      <IconPlus size={24} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );

  if (!photos) return <Layout title="Fotos" actions={actions}><Loading error={error} />{upload.element}</Layout>;
  return (
    <>
      <PhotoBrowser layout={{ title: 'Fotos', actions }} photos={photos}
        empty={(
          <EmptyState icon={IconImages} title="Nenhuma foto ainda" subtitle="Crie um álbum e envie fotos da galeria do celular.">
            <Link to="/albuns" className="btn primary">Ir para Álbuns</Link>
          </EmptyState>
        )} />
      {upload.element}
    </>
  );
}
