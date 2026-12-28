// Lixeira: fotos na lixeira do OneDrive. Segure para recuperar; "Esvaziar" tira todas daqui (pede confirmação).
// Usado por: app/App.jsx

import { useLocation, useNavigate } from 'react-router-dom';
import { useData } from '../../api/store';
import EmptyState from '../../shared/components/feedback/EmptyState';
import Loading from '../../shared/components/feedback/Loading';
import { IconRestore, IconTrash } from '../../shared/components/icons';
import Layout from '../../shared/components/layout/Layout';
import PhotoGrid from '../../shared/components/photos/PhotoGrid';
import SelectionBars from '../../shared/components/photos/SelectionBars';
import { useConfirm } from '../../shared/confirm/ConfirmContext';
import usePhotoActions from '../../shared/hooks/usePhotoActions';
import useSelection from '../../shared/hooks/useSelection';
import { photosText } from '../../shared/utils/photos';

export default function Trash() {
  const navigate = useNavigate();
  const location = useLocation();
  const confirm = useConfirm();
  const actions = usePhotoActions();
  const selection = useSelection();
  const { data: photos, error } = useData('photos?view=trash');
  const ids = [...selection.ids];

  async function purge(list) {
    const ok = await confirm({
      title: `Apagar ${photosText(list.length)} de vez do app?`,
      message: 'Elas somem daqui. No OneDrive continuam na lixeira de lá por 30 dias, e dá para recuperar pelo site.',
      confirmLabel: 'Apagar de vez',
    });
    if (ok) await actions.purge(list).then(selection.clear, () => {});
  }

  const header = selection.active && (
    <SelectionBars count={ids.length} onCancel={selection.clear} onAll={() => selection.selectAll(photos)}
      actions={[
        { key: 'restore', label: 'Recuperar', icon: IconRestore, onClick: () => actions.restore(ids).then(selection.clear, () => {}) },
        { key: 'purge', label: 'Apagar de vez', icon: IconTrash, danger: true, onClick: () => purge(ids) },
      ]} />
  );
  const empty = photos?.length > 0 && (
    <button type="button" className="link-btn" onClick={() => purge(photos.map((p) => p.id))}>Esvaziar</button>
  );

  return (
    <Layout title="Lixeira" crumbs={[{ to: '/menu', label: 'Menu' }]} small actions={empty} header={header || undefined}>
      {!photos ? <Loading error={error} /> : photos.length ? (
        <PhotoGrid photos={photos} group="none" selection={selection}
          onOpen={(p) => navigate(`/foto/${p.id}`, { state: { ids: photos.map((x) => x.id), background: location } })} />
      ) : <EmptyState icon={IconTrash} title="Lixeira vazia" />}
    </Layout>
  );
}
