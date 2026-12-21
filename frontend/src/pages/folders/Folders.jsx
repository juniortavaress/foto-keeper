// Aba Pastas: os arquivos do OneDrive exatamente como estão lá (como o app de arquivos do celular).
// O + cria pasta ou envia fotos para a pasta aberta; o ⋮ renomeia, muda de lugar ou apaga a pasta.
// Usado por: app/App.jsx

import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client';
import { refresh, useData } from '../../api/store';
import EmptyState from '../../shared/components/feedback/EmptyState';
import Loading from '../../shared/components/feedback/Loading';
import { IconChevronRight, IconFolder, IconMore, IconPlus } from '../../shared/components/icons';
import Layout from '../../shared/components/layout/Layout';
import PhotoBrowser from '../../shared/components/photos/PhotoBrowser';
import { useConfirm } from '../../shared/confirm/ConfirmContext';
import usePickPhotos from '../../shared/hooks/usePickPhotos';
import FolderModal from '../../shared/ui/modals/folders/FolderModal';
import PopoverMenu from '../../shared/ui/popover/PopoverMenu';
import { useToast } from '../../shared/ui/toast/ToastProvider';
import { photosText, plural } from '../../shared/utils/photos';

const ICON = { size: 24, strokeWidth: 1.8, 'aria-hidden': true };

// "2 pastas · 30 fotos"
function meta(f) {
  const parts = [];
  if (f.folders) parts.push(plural(f.folders, 'pasta', 'pastas'));
  if (f.photos || !f.folders) parts.push(photosText(f.photos));
  return parts.join(' · ');
}

function FolderList({ folders }) {
  if (!folders.length) return null;
  return (
    <ul className="list folder-list">
      {folders.map((f) => (
        <li key={f.id}>
          <Link to={`/pastas/${f.id}`}>
            <IconFolder size={22} strokeWidth={1.6} className="folder-icon" aria-hidden="true" />
            <span className="grow">{f.name}<small>{meta(f)}</small></span>
            <IconChevronRight size={18} className="muted" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function Folders() {
  const { id } = useParams();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const { data, error } = useData(id ? `folders/${id}` : 'folders');
  const folder = data?.folder;
  const upload = usePickPhotos({ folderId: folder?.id ?? null });
  const [menu, setMenu] = useState(null); // 'add' | 'more'
  const [modal, setModal] = useState(null); // 'create' | 'edit'

  async function remove() {
    const ok = await confirm({ title: `Apagar a pasta "${folder.name}"?`, message: 'Só dá para apagar vazia. Ela vai para a lixeira do OneDrive.' });
    if (!ok) return;
    try {
      await api.del(`folders/${folder.id}`);
      await refresh(() => true);
      toast(`Pasta "${folder.name}" apagada`);
      navigate(folder.parentId ? `/pastas/${folder.parentId}` : '/pastas', { replace: true });
    } catch (err) {
      toast(err.message);
    }
  }

  const addItems = [
    { label: 'Nova pasta', hint: 'Criada no OneDrive na hora', onClick: () => setModal('create') },
    { label: 'Enviar fotos', hint: folder ? `Para ${folder.name}` : 'Para a pasta principal', onClick: upload.pick },
  ];
  const moreItems = [
    { label: 'Renomear ou mudar de lugar', onClick: () => setModal('edit') },
    { label: 'Apagar', hint: 'Só se estiver vazia', danger: true, onClick: remove },
  ];
  const actions = (
    <>
      <button type="button" className="icon-btn" onClick={() => setMenu('add')} aria-label="Criar ou enviar" title="Criar ou enviar"><IconPlus {...ICON} /></button>
      {folder && <button type="button" className="icon-btn" onClick={() => setMenu('more')} aria-label="Mais opções" title="Mais opções"><IconMore {...ICON} /></button>}
    </>
  );
  const crumbs = data ? [{ to: '/pastas', label: 'Pastas' }, ...data.path.slice(0, -1).map((p) => ({ to: `/pastas/${p.id}`, label: p.name }))] : [];
  const layout = { title: folder ? folder.name : 'Pastas', actions, crumbs: folder ? crumbs : undefined, back: folder ? true : undefined };

  const extras = (
    <>
      {menu && <PopoverMenu label={menu === 'add' ? 'Criar ou enviar' : 'Opções'} items={menu === 'add' ? addItems : moreItems} onClose={() => setMenu(null)} />}
      {modal === 'create' && <FolderModal parentId={folder?.id ?? null} onClose={() => setModal(null)} />}
      {modal === 'edit' && <FolderModal folder={folder} onClose={() => setModal(null)} />}
      {upload.element}
    </>
  );

  if (!data) return <Layout {...layout}><Loading error={error} />{extras}</Layout>;
  const empty = !data.folders.length && (
    <EmptyState icon={IconFolder} title="Pasta vazia" subtitle="Crie uma pasta ou envie fotos da galeria do celular.">
      <button type="button" className="btn primary" onClick={upload.pick}>Enviar fotos</button>
    </EmptyState>
  );
  return (
    <>
      <PhotoBrowser layout={layout} photos={data.photos} empty={empty || null}
        top={(
          <>
            <p className="page-note mono folder-path">{data.fullPath}</p>
            <FolderList folders={data.folders} />
            {data.folders.length > 0 && data.photos.length > 0 && <p className="label section-label">Fotos</p>}
          </>
        )} />
      {extras}
    </>
  );
}
