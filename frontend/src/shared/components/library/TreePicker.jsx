// Escolha de destino numa árvore: coleções e álbuns do app, ou as pastas do OneDrive (source="folders/tree").
// Usado por:
//   - shared/ui/modals/folders/FolderModal.jsx
//   - shared/ui/modals/library/CreateNodeModal.jsx
//   - shared/ui/modals/library/EditNodeModal.jsx
//   - shared/ui/modals/library/MoveNodesModal.jsx
//   - shared/ui/modals/photos/AddToAlbumModal.jsx
//   - shared/ui/modals/photos/MovePhotosModal.jsx
//   - shared/ui/modals/photos/UploadPhotosModal.jsx

import { useEffect, useState } from 'react';
import { useData } from '../../../api/store';
import Loading from '../feedback/Loading';
import { IconAlbums, IconCheck, IconChevronDown, IconChevronRight, IconFolder, IconImages } from '../icons';

// Ids dos itens acima de `id` (para abrir o caminho até o escolhido)
function ancestors(nodes, id, path = []) {
  for (const n of nodes) {
    if (n.id === id) return path;
    const found = ancestors(n.children, id, [...path, n.id]);
    if (found) return found;
  }
  return null;
}

/**
 * value:   id escolhido (ou null = início, quando `root` existe)
 * allow:   (node) => true, ou um texto curto dizendo por que não dá (aparece no lugar da contagem)
 * root:    texto da opção "Álbuns (início)"; sem ele, o início não é escolhível
 * hide:    (node) => true esconde o item e o que estiver dentro
 * source:  'nodes/tree' (álbuns) ou 'folders/tree' (pastas)
 * Começa fechada: a seta ao lado abre o que tem dentro.
 */
export default function TreePicker({ value, onChange, allow = () => true, root, hide, source = 'nodes/tree' }) {
  const folders = source === 'folders/tree';
  const { data: tree, error } = useData(source);
  const [open, setOpen] = useState(() => new Set());

  // O escolhido (ex.: pasta recém-criada) sempre fica à vista
  useEffect(() => {
    const path = tree && value != null ? ancestors(tree, value) : null;
    if (path?.length) setOpen((o) => new Set([...o, ...path]));
  }, [tree, value]);

  if (!tree) return <Loading error={error} />;
  const prune = (nodes) => nodes.filter((n) => !hide?.(n)).map((n) => ({ ...n, children: prune(n.children) }));
  const toggle = (id) => setOpen((o) => {
    const next = new Set(o);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  const rows = (nodes, depth) => nodes.flatMap((n) => {
    const ok = allow(n);
    const Icon = folders ? IconFolder : n.kind === 'collection' ? IconAlbums : IconImages;
    const isOpen = open.has(n.id);
    return [
      <div key={n.id} className="tree-item" style={{ paddingLeft: (depth + (root ? 1 : 0)) * 20 }}>
        {n.children.length ? (
          <button type="button" className="tree-toggle" onClick={() => toggle(n.id)}
            aria-label={isOpen ? `Fechar ${n.name}` : `Abrir ${n.name}`} aria-expanded={isOpen}>
            {isOpen ? <IconChevronDown size={16} aria-hidden="true" /> : <IconChevronRight size={16} aria-hidden="true" />}
          </button>
        ) : <span className="tree-toggle" aria-hidden="true" />}
        <button type="button" role="option" className="tree-row" disabled={ok !== true}
          aria-pressed={value === n.id} aria-selected={value === n.id} onClick={() => onChange(n.id)}>
          <Icon size={16} aria-hidden="true" />
          <span className="name">{n.name}</span>
          {ok !== true && <span className="mono">{ok}</span>}
          {value === n.id && <IconCheck size={16} aria-hidden="true" />}
        </button>
      </div>,
      ...(isOpen ? rows(n.children, depth + 1) : []),
    ];
  });
  const visible = prune(tree);

  return (
    <div className="tree" role="listbox" aria-label="Destino">
      {root && (
        <div className="tree-item">
          <span className="tree-toggle" aria-hidden="true" />
          <button type="button" role="option" className="tree-row"
            aria-pressed={value === null} aria-selected={value === null} onClick={() => onChange(null)}>
            <IconFolder size={16} aria-hidden="true" />
            <span className="name">{root}</span>
            {value === null && <IconCheck size={16} aria-hidden="true" />}
          </button>
        </div>
      )}
      {rows(visible, 0)}
      {visible.length === 0 && !root && <p className="state">{folders ? 'Nenhuma pasta ainda.' : 'Nenhum álbum ainda. Crie um em Álbuns, no +.'}</p>}
    </div>
  );
}
