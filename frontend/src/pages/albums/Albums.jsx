// Aba Álbuns: coleções (só no app) e álbuns (copiados para os álbuns do OneDrive). No início, o "Sem álbum".
// O + cria coleção, álbum ou envia fotos; o ⋮ edita ou apaga a coleção/álbum aberto.
// Usado por: app/App.jsx

import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client';
import { refresh, useData } from '../../api/store';
import EmptyState from '../../shared/components/feedback/EmptyState';
import Loading from '../../shared/components/feedback/Loading';
import { IconAlbums, IconImages, IconMore, IconPlus } from '../../shared/components/icons';
import Layout from '../../shared/components/layout/Layout';
import PhotoBrowser from '../../shared/components/photos/PhotoBrowser';
import { useConfirm } from '../../shared/confirm/ConfirmContext';
import usePickPhotos from '../../shared/hooks/usePickPhotos';
import CreateNodeModal from '../../shared/ui/modals/library/CreateNodeModal';
import EditNodeModal from '../../shared/ui/modals/library/EditNodeModal';
import PopoverMenu from '../../shared/ui/popover/PopoverMenu';
import { useToast } from '../../shared/ui/toast/ToastProvider';
import NodeCard from './components/NodeCard';

const ICON = { size: 24, strokeWidth: 1.8, 'aria-hidden': true };

function Cards({ children: nodes, loose, moveInto }) {
  const collections = nodes.filter((n) => n.kind === 'collection');
  const albums = nodes.filter((n) => n.kind === 'album');
  // "Sem álbum" aparece no início, entre os álbuns, só quando tem foto.
  const looseCard = loose?.photos > 0 && (
    <NodeCard key="loose" to="/albuns/sem-album" node={{ name: 'Sem álbum', kind: 'album', covers: loose.covers, photos: loose.photos }} />
  );
  // Com os dois tipos, separa em seções; com um só, a grade fica direta.
  const both = collections.length > 0 && (albums.length > 0 || looseCard);
  return (
    <>
      {both && <p className="label section-label">Coleções</p>}
      {collections.length > 0 && <div className="cards">{collections.map((n) => <NodeCard key={n.id} node={n} onDropNode={(id) => moveInto(id, n.id, n.name)} />)}</div>}
      {both && <p className="label section-label">Álbuns</p>}
      {(albums.length > 0 || looseCard) && <div className="cards">{looseCard}{albums.map((n) => <NodeCard key={n.id} node={n} />)}</div>}
    </>
  );
}

export default function Albums() {
  const { id } = useParams();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const { data, error } = useData(id ? `nodes/${id}` : 'nodes');
  const node = data?.node;
  const isAlbum = node?.kind === 'album';
  const { data: photos, error: photosError } = useData(isAlbum ? `nodes/${id}/photos` : null);
  const upload = usePickPhotos({ album: isAlbum ? { id: node.id, name: node.name } : null });
  const [menu, setMenu] = useState(null); // 'add' | 'more'
  const [creating, setCreating] = useState(null); // tipo a criar
  const [editing, setEditing] = useState(false);

  async function remove() {
    const ok = await confirm({
      title: `Apagar "${node.name}"?`,
      message: isAlbum
        ? 'Só o álbum some do app; as fotos continuam nas pastas. No OneDrive, o álbum só sai pelo site (a Microsoft não deixa o app apagar).'
        : 'Só dá para apagar a coleção vazia.',
    });
    if (!ok) return;
    try {
      await api.del(`nodes/${node.id}`);
      await refresh(() => true);
      toast(`"${node.name}" apagado`);
      navigate(node.parentId ? `/albuns/${node.parentId}` : '/albuns', { replace: true });
    } catch (err) {
      toast(err.message);
    }
  }

  const addItems = [
    ...(isAlbum ? [] : [
      { label: 'Nova coleção', hint: 'Só no app, para agrupar álbuns', onClick: () => setCreating('collection') },
      { label: 'Novo álbum', hint: 'Vai também para os álbuns do OneDrive', onClick: () => setCreating('album') },
    ]),
    ...(isAlbum ? [{ label: 'Enviar fotos', hint: `Para ${node.name}`, onClick: upload.pick }] : []),
  ];
  const moreItems = node ? [
    { label: 'Renomear ou mudar de lugar', onClick: () => setEditing(true) },
    { label: 'Apagar', hint: isAlbum ? 'As fotos ficam nas pastas' : 'Só se estiver vazia', danger: true, onClick: remove },
  ] : [];

  const actions = (
    <>
      <button type="button" className="icon-btn" onClick={() => setMenu('add')} aria-label="Criar ou enviar" title="Criar ou enviar">
        <IconPlus {...ICON} />
      </button>
      {node && (
        <button type="button" className="icon-btn" onClick={() => setMenu('more')} aria-label="Mais opções" title="Mais opções">
          <IconMore {...ICON} />
        </button>
      )}
    </>
  );
  // Soltar um cartão numa coleção (ou na trilha, para tirar da coleção) muda ele de lugar
  async function moveInto(movingId, parentId, parentName) {
    const moving = data.children.find((n) => n.id === movingId);
    try {
      await api.patch(`nodes/${movingId}`, { parentId });
      await refresh(() => true);
      toast(`"${moving?.name ?? 'Item'}" agora está em "${parentName}"`);
    } catch (err) {
      toast(err.message);
    }
  }
  const crumbs = data ? [
    { to: '/albuns', label: 'Álbuns', onDropNode: (m) => moveInto(m, null, 'Álbuns') },
    ...data.path.slice(0, -1).map((p) => ({ to: `/albuns/${p.id}`, label: p.name, onDropNode: (m) => moveInto(m, p.id, p.name) })),
  ] : [];
  const layout = { title: node ? node.name : 'Álbuns', actions, crumbs: node ? crumbs : undefined };

  const extras = (
    <>
      {menu && <PopoverMenu label={menu === 'add' ? 'Criar ou enviar' : 'Opções'} items={menu === 'add' ? addItems : moreItems} onClose={() => setMenu(null)} />}
      {creating && <CreateNodeModal kind={creating} parentId={node?.kind === 'collection' ? node.id : null} onClose={() => setCreating(null)} />}
      {editing && <EditNodeModal node={node} onClose={() => setEditing(false)} />}
      {upload.element}
    </>
  );

  if (!data || (isAlbum && !photos)) {
    return <Layout {...layout}><Loading error={error || photosError} />{extras}</Layout>;
  }

  if (isAlbum) {
    return (
      <>
        <PhotoBrowser layout={layout} photos={photos} album={node}
          empty={(
            <EmptyState icon={IconImages} title="Álbum vazio"
              subtitle="Em Fotos ou Pastas, segure fotos e use Adicionar a álbum. Ou envie da galeria do celular.">
              <button type="button" className="btn primary" onClick={upload.pick}>Enviar fotos</button>
            </EmptyState>
          )} />
        {extras}
      </>
    );
  }

  return (
    <Layout {...layout}>
      {data.children.length || data.loose?.photos ? <Cards loose={data.loose} moveInto={moveInto}>{data.children}</Cards> : (
        <EmptyState icon={IconAlbums} title={node ? 'Coleção vazia' : 'Nenhum álbum ainda'}
          subtitle={node ? 'Crie álbuns ou outras coleções aqui dentro.' : 'Crie coleções (ex.: 2026) e álbuns do seu jeito. As pastas do OneDrive ficam na aba Pastas.'}>
          <button type="button" className="btn primary" onClick={() => setCreating(node ? 'album' : 'collection')}>
            {node ? 'Novo álbum' : 'Nova coleção'}
          </button>
        </EmptyState>
      )}
      {extras}
    </Layout>
  );
}
