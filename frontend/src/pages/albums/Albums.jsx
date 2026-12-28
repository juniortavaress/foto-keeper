// Aba Álbuns: coleções e álbuns, só no app. No início, o "Sem álbum".
// O ⋮ cria coleção, álbum ou envia fotos, e edita ou apaga a coleção/álbum aberto.
// Usado por: app/App.jsx

import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client';
import { refresh, useData } from '../../api/store';
import EmptyState from '../../shared/components/feedback/EmptyState';
import Loading from '../../shared/components/feedback/Loading';
import { IconAlbums, IconImages, IconMore, IconMove, IconTrash } from '../../shared/components/icons';
import Layout from '../../shared/components/layout/Layout';
import PhotoBrowser from '../../shared/components/photos/PhotoBrowser';
import SelectionBars from '../../shared/components/photos/SelectionBars';
import { useConfirm } from '../../shared/confirm/ConfirmContext';
import usePickPhotos from '../../shared/hooks/usePickPhotos';
import useSelection from '../../shared/hooks/useSelection';
import CreateNodeModal from '../../shared/ui/modals/library/CreateNodeModal';
import EditNodeModal from '../../shared/ui/modals/library/EditNodeModal';
import MoveNodesModal from '../../shared/ui/modals/library/MoveNodesModal';
import PopoverMenu from '../../shared/ui/popover/PopoverMenu';
import { useToast } from '../../shared/ui/toast/ToastProvider';
import { keptAlbums, offlineAvailable, setAlbumKept } from '../../shared/utils/offlineCache';
import NodeCard from './components/NodeCard';

const ICON = { size: 24, strokeWidth: 1.8, 'aria-hidden': true };

function Cards({ children: nodes, loose, moveInto, reorder, selection }) {
  // Arrastar um cartão selecionado leva todos os selecionados
  const dragIds = (n) => (selection.ids.has(n.id) ? [...selection.ids] : [n.id]);
  const pick = { selecting: selection.active, onHold: selection.start, onToggle: selection.toggle, dragIds, onReorder: reorder };
  const collections = nodes.filter((n) => n.kind === 'collection');
  const albums = nodes.filter((n) => n.kind === 'album');
  // "Sem álbum" aparece no início, entre os álbuns, só quando tem foto.
  const looseCard = loose?.photos > 0 && (
    <NodeCard key="loose" to="/albuns/sem-album" node={{ name: 'Sem álbum', kind: 'album', covers: loose.covers, photos: loose.photos }} />
  );
  // Com os dois tipos, uma chave escolhe qual mostrar (lembrada enquanto o app está aberto); com um só, a grade fica direta
  const both = collections.length > 0 && (albums.length > 0 || looseCard);
  const [tab, setTab] = useState(() => sessionStorage.getItem('albumsTab') || 'albums');
  const pickTab = (t) => { sessionStorage.setItem('albumsTab', t); setTab(t); };
  const showAlbums = !both || tab === 'albums';
  const showCollections = !both || tab === 'collections';
  const tabButton = (id, label, count) => (
    // Arrastando um álbum por cima da aba, ela abre: dá para soltar numa coleção
    <button type="button" role="tab" aria-selected={tab === id} onClick={() => pickTab(id)}
      onDragOver={(e) => { if (e.dataTransfer?.types?.includes('application/x-node-ids')) { e.preventDefault(); if (tab !== id) pickTab(id); } }}>
      {label}<span>{count}</span>
    </button>
  );
  return (
    <>
      {both && (
        <div className="kind-tabs" role="tablist" aria-label="Mostrar">
          {tabButton('albums', 'Álbuns', albums.length + (looseCard ? 1 : 0))}
          {tabButton('collections', 'Coleções', collections.length)}
        </div>
      )}
      {showAlbums && (albums.length > 0 || looseCard) && <div className="cards">{looseCard}{albums.map((n) => <NodeCard key={n.id} node={n} selected={selection.ids.has(n.id)} {...pick} />)}</div>}
      {showCollections && collections.length > 0 && <div className="cards">{collections.map((n) => <NodeCard key={n.id} node={n} onDropNode={(ids) => moveInto(ids, n.id, n.name)} selected={selection.ids.has(n.id)} {...pick} />)}</div>}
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
  const [menu, setMenu] = useState(false);
  const [creating, setCreating] = useState(null); // tipo a criar
  const [editing, setEditing] = useState(false);
  const selection = useSelection();
  const [kept, setKept] = useState(keptAlbums);
  const [movingNodes, setMovingNodes] = useState(false);
  const chosen = (data?.children || []).filter((n) => selection.ids.has(n.id));
  const { clear } = selection;
  useEffect(() => { clear(); }, [id, clear]); // trocar de coleção limpa a seleção

  // Apagar os selecionados: álbuns somem só do app (fotos ficam); coleção só vazia
  async function removeChosen() {
    const albums = chosen.filter((n) => n.kind === 'album').length;
    const ok = await confirm({
      title: `Apagar ${chosen.length === 1 ? `"${chosen[0].name}"` : `${chosen.length} itens`}?`,
      // Só fala do que está selecionado: álbum, coleção ou os dois
      message: [
        albums ? `${albums === 1 ? 'O álbum some' : 'Os álbuns somem'} do app; as fotos continuam nas pastas.` : '',
        chosen.length > albums ? 'Coleção só é apagada se estiver vazia.' : '',
      ].filter(Boolean).join(' '),
      confirmLabel: 'Apagar',
    });
    if (!ok) return;
    const failed = [];
    for (const n of chosen) {
      try {
        await api.del(`nodes/${n.id}`);
      } catch {
        failed.push(n.name);
      }
    }
    clear();
    await refresh(() => true);
    const gone = chosen.length - failed.length;
    toast(failed.length
      ? `${gone} apagado(s). Não deu para apagar: ${failed.join(', ')} (coleção com itens dentro)`
      : `${gone === 1 ? '1 item apagado' : `${gone} itens apagados`}`);
  }

  async function remove() {
    const ok = await confirm({
      title: `Apagar "${node.name}"?`,
      message: isAlbum
        ? 'Só o álbum some; as fotos continuam nas pastas.'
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
      { label: 'Novo álbum', onClick: () => setCreating('album') },
    ]),
    ...(isAlbum ? [{ label: 'Enviar fotos', hint: `Para ${node.name}`, onClick: upload.pick }] : []),
  ];
  // Manter baixado: as fotos do álbum em boa qualidade no aparelho, abrindo sem internet
  async function toggleKept() {
    if (!offlineAvailable()) { toast('Só funciona no app publicado (instalado ou aberto pelo site).'); return; }
    const on = !kept.includes(node.id);
    setKept(on ? [...kept, node.id] : kept.filter((a) => a !== node.id));
    toast(on ? `Baixando "${node.name}" para o aparelho…` : `"${node.name}" não fica mais no aparelho.`);
    await setAlbumKept(node.id, on).catch(() => {});
    if (on) toast(`"${node.name}" guardado no aparelho.`);
  }

  const moreItems = node ? [
    ...(isAlbum ? [{ label: 'Manter baixado', hint: 'Abre na hora e sem internet', checked: kept.includes(node.id), onClick: toggleKept }] : []),
    { label: 'Renomear ou mudar de lugar', onClick: () => setEditing(true) },
    { label: 'Apagar', hint: isAlbum ? 'As fotos ficam nas pastas' : 'Só se estiver vazia', danger: true, onClick: remove },
  ] : [];

  const actions = (
    <>
      {/* Um botão só: criar, enviar e as opções do álbum/coleção aberto */}
      <button type="button" className="icon-btn" onClick={() => setMenu(true)} aria-label="Mais opções" title="Mais opções">
        <IconMore {...ICON} />
      </button>
    </>
  );
  // Soltar um cartão numa coleção (ou na trilha, para tirar da coleção) muda ele de lugar
  // Cartão solto na borda de outro do mesmo tipo: muda a ordem deste nível (coleções e álbuns ficam cada um no seu grupo)
  async function reorder(ids, target, place) {
    const kids = data.children;
    const moving = kids.filter((n) => ids.includes(n.id));
    if (moving.length !== ids.length || moving.some((n) => n.kind !== target.kind)) return;
    const rest = kids.filter((n) => !ids.includes(n.id)).map((n) => n.id);
    const at = rest.indexOf(target.id) + (place === 'after' ? 1 : 0);
    const next = [...rest.slice(0, at), ...moving.map((n) => n.id), ...rest.slice(at)];
    try {
      await api.post('nodes/reorder', { parentId: data.node?.id ?? null, ids: next });
      await refresh((k) => k.startsWith('nodes'));
    } catch (err) {
      toast(err.message);
    }
  }

  async function moveInto(ids, parentId, parentName) {
    const moving = data.children.find((n) => n.id === ids[0]);
    try {
      for (const movingId of ids) await api.patch(`nodes/${movingId}`, { parentId });
      selection.clear();
      toast(ids.length === 1 ? `"${moving?.name ?? 'Item'}" agora está em "${parentName}"` : `${ids.length} itens agora estão em "${parentName}"`);
    } catch (err) {
      toast(err.message);
    } finally {
      await refresh(() => true);
    }
  }
  const crumbs = data ? [
    { to: '/albuns', label: 'Álbuns', onDropNode: (m) => moveInto(m, null, 'Álbuns') },
    ...data.path.slice(0, -1).map((p) => ({ to: `/albuns/${p.id}`, label: p.name, onDropNode: (m) => moveInto(m, p.id, p.name) })),
  ] : [];
  const selectionHeader = selection.active && (
    <SelectionBars count={selection.ids.size} onCancel={clear} words={['selecionado', 'selecionados']}
      onAll={() => selection.selectAll(data.children)}
      actions={[
        { key: 'move', label: 'Mover', icon: IconMove, onClick: () => setMovingNodes(true) },
        { key: 'trash', label: 'Apagar', icon: IconTrash, danger: true, onClick: removeChosen },
      ]} />
  );
  const layout = { title: node ? node.name : 'Álbuns', actions, crumbs: node ? crumbs : undefined };

  const extras = (
    <>
      {menu && <PopoverMenu label="Opções" items={[...addItems, ...moreItems]} onClose={() => setMenu(false)} />}
      {creating && <CreateNodeModal kind={creating} parentId={node?.kind === 'collection' ? node.id : null} onClose={() => setCreating(null)} />}
      {editing && <EditNodeModal node={node} onClose={() => setEditing(false)} />}
      {movingNodes && <MoveNodesModal nodes={chosen} onDone={clear} onClose={() => setMovingNodes(false)} />}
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
    <Layout {...layout} header={selectionHeader || undefined}>
      {data.children.length || data.loose?.photos ? <Cards loose={data.loose} moveInto={moveInto} reorder={reorder} selection={selection}>{data.children}</Cards> : (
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
