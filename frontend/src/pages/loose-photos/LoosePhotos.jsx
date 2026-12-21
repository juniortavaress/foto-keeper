// Álbum automático "Sem álbum": fotos das pastas que não estão em nenhum álbum (segure e use Adicionar a álbum).
// Usado por: app/App.jsx

import { useData } from '../../api/store';
import EmptyState from '../../shared/components/feedback/EmptyState';
import Loading from '../../shared/components/feedback/Loading';
import { IconCheck } from '../../shared/components/icons';
import Layout from '../../shared/components/layout/Layout';
import PhotoBrowser from '../../shared/components/photos/PhotoBrowser';

export default function LoosePhotos() {
  const { data: photos, error } = useData('photos?view=loose');
  const layout = { title: 'Sem álbum', back: '/albuns', crumbs: [{ to: '/albuns', label: 'Álbuns' }] };
  if (!photos) return <Layout {...layout}><Loading error={error} /></Layout>;
  return (
    <PhotoBrowser layout={layout} photos={photos}
      empty={<EmptyState icon={IconCheck} title="Tudo organizado" subtitle="Todas as fotos estão em algum álbum." />} />
  );
}
