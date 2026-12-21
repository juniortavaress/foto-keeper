// Aba Pastas: os arquivos do OneDrive exatamente como estão lá (como o app de arquivos do celular).
// O + cria pasta ou envia fotos para a pasta aberta; o ⋮ renomeia, muda de lugar ou apaga a pasta.
// Usado por: app/App.jsx

import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client';
import { refresh, useData } from '../../api/store';
import EmptyState from '../../shared/components/feedback/EmptyState';
import Loading from '../../shared/components/feedback/Loading';
import { IconChevronRight, IconEdit, IconFolder, IconFolderPlus, IconFolderUp, IconMore, IconPlus, IconTrash, IconUpload } from '../../shared/components/icons';
import Layout from '../../shared/components/layout/Layout';
import PhotoBrowser from '../../shared/components/photos/PhotoBrowser';
import { useConfirm } from '../../shared/confirm/ConfirmContext';
import useNodeDrop, { dragProps } from '../../shared/hooks/useNodeDrop';
import usePhotoActions from '../../shared/hooks/usePhotoActions';
import usePickPhotos from '../../shared/hooks/usePickPhotos';
import DeleteFolderModal from '../../shared/ui/modals/folders/DeleteFolderModal';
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

// Linha de pasta: arrastável, e soltar outra pasta nela move a outra para dentro
function FolderRow({ folder, onMove, onPhotos, onReorder }) {
  const drop = useNodeDrop((ids) => onMove(ids, folder.id, folder.name), folder.id, (ids) => onPhotos(ids, folder.id, folder.name),
    (ids, place) => onReorder(ids, folder.id, place));
  return (
    <li className={drop.edge ? `drop-${drop.edge}` : undefined}>
      <Link to={`/pastas/${folder.id}`} className={drop.over ? 'drop-over' : ''} {...dragProps(() => [folder.id])} {...drop.props}>
        <IconFolder size={22} strokeWidth={1.6} className="folder-icon" aria-hidden="true" />
        <span className="grow">{folder.name}<small>{meta(folder)}</small></span>
        <IconChevronRight size={18} className="muted" aria-hidden="true" />
      </Link>
    </li>
  );
}

function FolderList({ folders, onMove, onPhotos, onReorder }) {
  if (!folders.length) return null;
  return (
    <ul className="list folder-list">
      {folders.map((f) => <FolderRow key={f.id} folder={f} onMove={onMove} onPhotos={onPhotos} onReorder={onReorder} />)}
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
  const [modal, setModal] = useState(null); // 'create' | 'edit' | 'deleting'
  const [fileOver, setFileOver] = useState(false);
  const photoActions = usePhotoActions();
  const { drop: dropFiles } = upload;

  // Fotos ou pastas arrastadas do Explorador e soltas em qualquer lugar da tela vão para a pasta aberta
  useEffect(() => {
    let depth = 0; // dragenter/leave disparam em cada filho: conta para saber quando saiu da janela
    const isFiles = (e) => e.dataTransfer?.types.includes('Files');
    const enter = (e) => { if (isFiles(e)) { depth += 1; setFileOver(true); } };
    const leave = (e) => { if (isFiles(e) && --depth <= 0) { depth = 0; setFileOver(false); } };
    const over = (e) => { if (isFiles(e)) e.preventDefault(); };
    const drop = (e) => {
      if (!isFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setFileOver(false);
      dropFiles(e.dataTransfer);
    };
    const events = [['dragenter', enter], ['dragleave', leave], ['dragover', over], ['drop', drop]];
    events.forEach(([t, fn]) => window.addEventListener(t, fn));
    return () => events.forEach(([t, fn]) => window.removeEventListener(t, fn));
  }, [dropFiles]);

  // Fim do modal de apagar: com sucesso, volta para a pasta de cima
  const afterDelete = useCallback(async (ok) => {
    setModal(null);
    if (ok) {
      toast(`Pasta "${folder.name}" apagada`);
      navigate(folder.parentId ? `/pastas/${folder.parentId}` : '/pastas', { replace: true });
    }
    await refresh((key) => key !== `folders/${folder.id}`);
  }, [folder, navigate, toast]);

  async function remove() {
    // Diz exatamente o que vai junto antes de apagar
    const { photos = 0, folders = 0 } = folder.contents || {};
    const parts = [photos && photosText(photos), folders && plural(folders, 'subpasta', 'subpastas')].filter(Boolean);
    const ok = await confirm({
      title: `Apagar a pasta "${folder.name}"?`,
      message: parts.length
        ? `Os itens dentro da pasta (${parts.join(' e ')}) serão apagados. Cada um fica 30 dias na lixeira.`
        : 'A pasta está vazia. Ela vai para a lixeira do OneDrive.',
      confirmLabel: photos ? 'Apagar com as fotos' : 'Apagar',
    });
    if (ok) setModal('deleting');
  }

  const addItems = [
    { label: 'Nova pasta', icon: IconFolderPlus, onClick: () => setModal('create') },
    { label: 'Enviar fotos', icon: IconUpload, onClick: upload.pick },
    { label: 'Enviar pasta', icon: IconFolderUp, onClick: upload.pickFolder },
  ];
  const moreItems = [
    { label: 'Renomear ou mover', icon: IconEdit, onClick: () => setModal('edit') },
    { label: 'Apagar pasta', icon: IconTrash, danger: true, onClick: remove },
  ];
  const actions = (
    <>
      <button type="button" className="icon-btn" onClick={() => setMenu('add')} aria-label="Criar ou enviar" title="Criar ou enviar"><IconPlus {...ICON} /></button>
      {folder && <button type="button" className="icon-btn" onClick={() => setMenu('more')} aria-label="Mais opções" title="Mais opções"><IconMore {...ICON} /></button>}
    </>
  );
  // Arrastar uma pasta para outra (ou para a trilha) muda ela de lugar no OneDrive
  async function moveFolder(ids, parentId, parentName) {
    const moving = data.folders.find((f) => f.id === ids[0]);
    try {
      for (const movingId of ids) await api.patch(`folders/${movingId}`, { parentId });
      await refresh(() => true);
      toast(`Pasta "${moving?.name ?? ''}" agora está em "${parentName}"`);
    } catch (err) {
      toast(err.message);
    }
  }
  // Pasta solta na borda de outra: muda a ordem deste nível (só no app). De outro nível, só muda se já estiver aqui.
  async function reorder(ids, targetId, place) {
    const here = data.folders.map((f) => f.id);
    if (!ids.every((i) => here.includes(i))) return;
    const rest = here.filter((i) => !ids.includes(i));
    const at = rest.indexOf(targetId) + (place === 'after' ? 1 : 0);
    const next = [...rest.slice(0, at), ...ids, ...rest.slice(at)];
    try {
      await api.post('folders/reorder', { parentId: folder?.id ?? null, ids: next });
      await refresh((k) => k.startsWith('folders'));
    } catch (err) {
      toast(err.message);
    }
  }
  // Fotos soltas numa pasta (ou na trilha) mudam de pasta no OneDrive
  const movePhotos = (ids, folderId, name) => photoActions.move(ids, folderId, name).catch(() => {});
  const crumbs = data ? [
    { to: '/pastas', label: 'Pastas', onDropNode: (m) => moveFolder(m, null, 'Pastas'), onDropPhotos: (ids) => movePhotos(ids, null, 'a pasta principal') },
    ...data.path.slice(0, -1).map((p) => ({
      to: `/pastas/${p.id}`, label: p.name, onDropNode: (m) => moveFolder(m, p.id, p.name), onDropPhotos: (ids) => movePhotos(ids, p.id, p.name),
    })),
  ] : [];
  const layout = { title: folder ? folder.name : 'Pastas', actions, crumbs: folder ? crumbs : undefined };

  const extras = (
    <>
      {menu && <PopoverMenu label={menu === 'add' ? 'Criar ou enviar' : 'Opções da pasta'} items={menu === 'add' ? addItems : moreItems} onClose={() => setMenu(null)} />}
      {modal === 'create' && <FolderModal parentId={folder?.id ?? null} onClose={() => setModal(null)} />}
      {modal === 'edit' && <FolderModal folder={folder} onClose={() => setModal(null)} />}
      {modal === 'deleting' && <DeleteFolderModal folder={folder} onDone={afterDelete} />}
      {upload.element}
      {fileOver && (
        <div className="file-drop" aria-hidden="true">
          <div><IconUpload size={32} /><strong>Solte para enviar para {folder ? folder.name : 'a pasta principal'}</strong><span>Fotos ou pastas inteiras</span></div>
        </div>
      )}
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
            <FolderList folders={data.folders} onMove={moveFolder} onPhotos={movePhotos} onReorder={reorder} />
            {data.folders.length > 0 && data.photos.length > 0 && <p className="label section-label photos-label">Fotos</p>}
          </>
        )} />
      {extras}
    </>
  );
}
