// Escolha de destino numa árvore: coleções e álbuns do app, ou as pastas do OneDrive (source="folders/tree").
// Usado por:
//   - shared/ui/modals/folders/FolderModal.jsx
//   - shared/ui/modals/library/CreateNodeModal.jsx
//   - shared/ui/modals/library/EditNodeModal.jsx
//   - shared/ui/modals/library/MoveNodesModal.jsx
//   - shared/ui/modals/photos/AddToAlbumModal.jsx
//   - shared/ui/modals/photos/MovePhotosModal.jsx
//   - shared/ui/modals/photos/UploadPhotosModal.jsx

import { useData } from '../../../api/store';
import Loading from '../feedback/Loading';
import { IconCheck, IconChevronDown, IconFolder, IconImages } from '../icons';

function flatten(nodes, depth = 0, out = []) {
  for (const n of nodes) {
    out.push({ ...n, depth });
    flatten(n.children, depth + 1, out);
  }
  return out;
}

/**
 * value:   id escolhido (ou null = início, quando `root` existe)
 * allow:   (node) => true, ou um texto curto dizendo por que não dá (aparece no lugar da contagem)
 * root:    texto da opção "Álbuns (início)"; sem ele, o início não é escolhível
 * hide:    (node) => true esconde o item e o que estiver dentro
 * source:  'nodes/tree' (álbuns) ou 'folders/tree' (pastas)
 */
export default function TreePicker({ value, onChange, allow = () => true, root, hide, source = 'nodes/tree' }) {
  const folders = source === 'folders/tree';
  const { data: tree, error } = useData(source);
  if (!tree) return <Loading error={error} />;
  const prune = (nodes) => nodes.filter((n) => !hide?.(n)).map((n) => ({ ...n, children: prune(n.children) }));
  const rows = flatten(prune(tree));

  return (
    <div className="tree" role="listbox" aria-label="Destino">
      {root && (
        <button type="button" role="option" className="tree-row" style={{ paddingLeft: 8 }}
          aria-pressed={value === null} aria-selected={value === null} onClick={() => onChange(null)}>
          <IconFolder size={16} aria-hidden="true" />
          <span className="name">{root}</span>
          {value === null && <IconCheck size={16} aria-hidden="true" />}
        </button>
      )}
      {rows.map((n) => {
        const ok = allow(n);
        const Icon = folders ? IconFolder : n.kind === 'collection' ? IconChevronDown : IconImages;
        return (
          <button key={n.id} type="button" role="option" className="tree-row" disabled={ok !== true}
            style={{ paddingLeft: 8 + (n.depth + (root ? 1 : 0)) * 20 }}
            aria-pressed={value === n.id} aria-selected={value === n.id} onClick={() => onChange(n.id)}>
            <Icon size={16} aria-hidden="true" />
            <span className="name">{n.name}</span>
            {ok !== true && <span className="mono">{ok}</span>}
            {value === n.id && <IconCheck size={16} aria-hidden="true" />}
          </button>
        );
      })}
      {rows.length === 0 && !root && <p className="state">{folders ? 'Nenhuma pasta ainda.' : 'Nenhum álbum ainda. Crie um em Álbuns, no +.'}</p>}
    </div>
  );
}
