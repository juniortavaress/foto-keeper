// Cartão de coleção (mosaico de 4 fotos) ou de álbum (uma capa), com nome e contagem.
// Usado por: pages/albums/Albums.jsx

import { Link } from 'react-router-dom';
import { IconCheck, IconImages } from '../../../shared/components/icons';
import useHold from '../hooks/useHold';
import useNodeDrop, { dragProps } from '../../../shared/hooks/useNodeDrop';
import { photoUrl, photosText, plural } from '../../../shared/utils/photos';

function meta(node) {
  if (node.kind === 'collection') {
    const parts = [];
    if (node.collections) parts.push(plural(node.collections, 'coleção', 'coleções'));
    parts.push(plural(node.albums, 'álbum', 'álbuns'));
    return parts.join(' · ');
  }
  return photosText(node.photos);
}

/**
 * node: cartão da API; to: link (padrão /albuns/:id); note: texto no lugar da contagem.
 * onDropNode(ids): faz do cartão (coleção) um lugar para soltar cartões arrastados; dragIds(node): o que vai junto ao arrastar.
 * selecting/selected/onHold/onToggle: seleção (segurar começa; no modo seleção, tocar marca).
 */
export default function NodeCard({ node, to, note, onDropNode, onReorder, selecting, selected, onHold, onToggle, dragIds }) {
  const drop = useNodeDrop(onDropNode, node.id, undefined, onReorder && ((ids, place) => onReorder(ids, node, place)), 'x');
  const hold = useHold(() => onHold?.(node));
  // No modo seleção, tocar marca/desmarca em vez de abrir
  const click = (e) => {
    // O clique que vem ao soltar depois de segurar não conta (senão desmarcaria na hora)
    if (hold.wasHeld()) { e.preventDefault(); return; }
    if (selecting) {
      e.preventDefault();
      onToggle?.(node);
    }
  };
  const selectable = Boolean(onHold);
  const covers = node.covers || [];
  const mosaic = node.kind === 'collection' && covers.length > 1;
  return (
    <Link to={to || `/albuns/${node.id}`} className={`card ${drop.over ? 'drop-over' : ''} ${drop.edge ? `drop-${drop.edge}` : ''} ${selected ? 'on' : ''}`}
      aria-pressed={selecting && selectable ? Boolean(selected) : undefined} onClick={click}
      onContextMenu={selectable ? (e) => e.preventDefault() : undefined}
      {...(node.id ? dragProps(() => (dragIds ? dragIds(node) : [node.id]), () => (node.covers || []).map((c) => photoUrl(c))) : {})} {...drop.props} {...(selectable ? hold.handlers : {})}>
      {selecting && selectable && <span className="card-check">{selected && <IconCheck size={13} strokeWidth={3.5} aria-hidden="true" />}</span>}
      {covers.length === 0 ? (
        <span className="card-cover empty"><IconImages size={28} strokeWidth={1.4} aria-hidden="true" /></span>
      ) : (
        // Coleção: uma capa por álbum, dividida em 2, 3 ou 4 partes conforme a quantidade
        <span className={`card-cover ${mosaic ? `mosaic m${Math.min(covers.length, 4)}` : ''}`}>
          {(mosaic ? covers.slice(0, 4) : covers.slice(0, 1)).map((c, i) => <img key={i} src={photoUrl(c)} alt="" loading="lazy" />)}
        </span>
      )}
      <strong>{node.name}</strong>
      <span className="mono">{note || meta(node)}</span>
    </Link>
  );
}
