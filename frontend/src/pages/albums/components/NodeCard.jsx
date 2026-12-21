// Cartão de coleção (mosaico de 4 fotos) ou de álbum (uma capa), com nome e contagem.
// Usado por: pages/albums/Albums.jsx

import { Link } from 'react-router-dom';
import { IconImages } from '../../../shared/components/icons';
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

/** node: cartão da API; to: link (padrão /albuns/:id); note: texto no lugar da contagem. */
export default function NodeCard({ node, to, note }) {
  const covers = node.covers || [];
  const mosaic = node.kind === 'collection' && covers.length > 1;
  return (
    <Link to={to || `/albuns/${node.id}`} className="card">
      {covers.length === 0 ? (
        <span className="card-cover empty"><IconImages size={28} strokeWidth={1.4} aria-hidden="true" /></span>
      ) : (
        <span className={`card-cover ${mosaic ? 'mosaic' : ''}`}>
          {(mosaic ? [0, 1, 2, 3] : [0]).map((i) => (covers[i]
            ? <img key={i} src={photoUrl(covers[i])} alt="" loading="lazy" />
            : <span key={i} />))}
        </span>
      )}
      <strong>{node.name}</strong>
      <span className="mono">{note || meta(node)}</span>
    </Link>
  );
}
