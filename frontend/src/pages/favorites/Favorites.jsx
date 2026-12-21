// Aba Favoritas: as fotos favoritas separadas por ano.
// Usado por: app/App.jsx

import { useData } from '../../api/store';
import EmptyState from '../../shared/components/feedback/EmptyState';
import Loading from '../../shared/components/feedback/Loading';
import { IconHeart } from '../../shared/components/icons';
import Layout from '../../shared/components/layout/Layout';
import PhotoBrowser from '../../shared/components/photos/PhotoBrowser';

export default function Favorites() {
  const { data: photos, error } = useData('photos?view=favorites');
  const count = photos?.length ? <span className="mono muted top-count">{photos.length}</span> : null;
  if (!photos) return <Layout title="Favoritas"><Loading error={error} /></Layout>;
  return (
    <PhotoBrowser layout={{ title: 'Favoritas', actions: count }} photos={photos} group="year"
      empty={<EmptyState icon={IconHeart} title="Nenhuma favorita" subtitle="Abra uma foto e toque no coração, ou segure várias e use Favoritar." />} />
  );
}
