// Lixeira: fotos apagadas. Segure para recuperar ou apagar de vez; "Esvaziar" apaga todas (pede confirmação).
// Usado por: app/App.jsx

import { useNavigate } from 'react-router-dom';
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
  const confirm = useConfirm();
  const actions = usePhotoActions();
  const selection = useSelection();
  const { data: photos, error } = useData('photos?view=trash');
  const ids = [...selection.ids];

  async function purge(list) {
    const ok = await confirm({
      title: `Apagar ${photosText(list.length)} de vez?`,
      message: 'Não dá para desfazer. Os arquivos saem deste app e, quando o OneDrive estiver conectado, de lá também.',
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
    <Layout title="Lixeira" back="/menu" small tabs={false} actions={empty} header={header || undefined}>
      {!photos ? <Loading error={error} /> : photos.length ? (
        <>
          <p className="page-note">Fotos ficam aqui até você recuperar ou apagar de vez. Segure uma foto para escolher.</p>
          <PhotoGrid photos={photos} group="none" selection={selection}
            onOpen={(p) => navigate(`/foto/${p.id}`, { state: { ids: photos.map((x) => x.id) } })} />
        </>
      ) : <EmptyState icon={IconTrash} title="Lixeira vazia" />}
    </Layout>
  );
}
