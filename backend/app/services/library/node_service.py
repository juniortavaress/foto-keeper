"""Coleções e álbuns do app. Coleção existe só aqui; álbum é copiado para os álbuns de fotos do OneDrive."""
from sqlalchemy import func

from app.core.errors import ApiError
from app.core.extensions import db
from app.models import KINDS, AlbumPhoto, Node, Photo



def get(node_id: int) -> Node:
    node = db.session.get(Node, node_id)
    if node is None:
        raise ApiError("Álbum ou coleção não encontrado.", 404)
    return node


def breadcrumb(node: Node | None) -> list[dict]:
    trail = []
    while node is not None:
        trail.append({"id": node.id, "name": node.name})
        node = node.parent
    return list(reversed(trail))


def loose_summary() -> dict:
    """O álbum automático "Sem álbum": fotos que não estão em nenhum álbum."""
    q = (Photo.query.filter(_alive(), ~Photo.id.in_(db.session.query(AlbumPhoto.photo_id)))
         .order_by(Photo.taken_at.desc()))
    return {"photos": q.count(), "covers": [p.id for p in q.limit(4)]}


def _alive():
    return Photo.deleted_at.is_(None)


def _covers(node_ids: list[int]) -> dict[int, list[int]]:
    """Até 4 fotos mais recentes de cada álbum (para capa e mosaico)."""
    if not node_ids:
        return {}
    rows = (db.session.query(AlbumPhoto.node_id, Photo.id)
            .join(Photo, Photo.id == AlbumPhoto.photo_id)
            .filter(AlbumPhoto.node_id.in_(node_ids), _alive())
            .order_by(AlbumPhoto.node_id, Photo.taken_at.desc()).all())
    out: dict[int, list[str]] = {}
    for nid, photo_id in rows:
        if len(out.setdefault(nid, [])) < 4:
            out[nid].append(photo_id)
    return out


def _counts(node_ids: list[int]) -> dict[int, int]:
    if not node_ids:
        return {}
    rows = (db.session.query(AlbumPhoto.node_id, func.count())
            .join(Photo, Photo.id == AlbumPhoto.photo_id)
            .filter(AlbumPhoto.node_id.in_(node_ids), _alive())
            .group_by(AlbumPhoto.node_id).all())
    return dict(rows)


def _kids_map() -> dict[int | None, list[Node]]:
    """Todos os nós numa consulta só, por pai (descer pela relação faria uma consulta por nó)."""
    by_parent: dict[int | None, list[Node]] = {}
    for n in Node.query.all():
        by_parent.setdefault(n.parent_id, []).append(n)
    return by_parent


def _descendant_albums(node: Node, kids: dict) -> list[Node]:
    out, stack = [], [node]
    while stack:
        n = stack.pop()
        if n.kind != "collection":
            out.append(n)
        stack.extend(kids.get(n.id, []))
    return out


def summarize(nodes: list[Node]) -> list[dict]:
    """Cartões da tela: nome, tipo, contagem e até 4 miniaturas."""
    kids = _kids_map()
    album_ids = {n.id: [a.id for a in _descendant_albums(n, kids)] for n in nodes}
    all_ids = sorted({i for ids in album_ids.values() for i in ids})
    covers, counts = _covers(all_ids), _counts(all_ids)
    out = []
    for n in nodes:
        ids = album_ids[n.id]
        # Coleção: a capa de cada álbum, até 4 (o mosaico se divide pela quantidade); álbum: as fotos dele
        thumbs = ([covers[i][0] for i in ids if covers.get(i)] if n.kind == "collection" else covers.get(n.id, []))[:4]
        item = {"id": n.id, "name": n.name, "kind": n.kind, "covers": thumbs,
                "photos": sum(counts.get(i, 0) for i in ids)}
        if n.kind == "collection":
            item["collections"] = sum(1 for c in kids.get(n.id, []) if c.kind == "collection")
            item["albums"] = len([a for a in ids if a != n.id])
        out.append(item)
    return out


def _sorted(nodes):
    # Álbuns soltos primeiro, coleções depois; dentro de cada um a ordem arrastada; sem ordem: anos do mais novo ao mais antigo, o resto por nome.
    def key(n):
        numeric = n.name.isdigit()
        return (n.kind == "collection", n.position is None, n.position or 0,
                not numeric, -int(n.name) if numeric else 0, n.name.lower())
    return sorted(nodes, key=key)


def children_of(node_id: int | None) -> dict:
    node = get(node_id) if node_id else None
    kids = Node.query.filter(Node.parent_id == node_id if node_id else Node.parent_id.is_(None)).all()
    out = {
        "node": ({"id": node.id, "name": node.name, "kind": node.kind, "parentId": node.parent_id} if node else None),
        "path": breadcrumb(node),
        "children": summarize(_sorted(kids)),
    }
    if node is None:
        out["loose"] = loose_summary()
    return out


def tree() -> list[dict]:
    """Árvore inteira (para escolher destino ao mover ou criar)."""
    nodes = Node.query.all()
    by_parent: dict[int | None, list[Node]] = {}
    for n in nodes:
        by_parent.setdefault(n.parent_id, []).append(n)

    def build(pid):
        return [{"id": n.id, "name": n.name, "kind": n.kind, "children": build(n.id)}
                for n in _sorted(by_parent.get(pid, []))]
    return build(None)


def _clean_name(name) -> str:
    name = (name or "").strip() if isinstance(name, str) else ""
    if not name:
        raise ApiError("Dê um nome.")
    if len(name) > 120:
        raise ApiError("Nome muito longo (até 120 letras).")
    if any(c in name for c in '\\/:*?"<>|'):
        raise ApiError('O nome não pode ter \\ / : * ? " < > |.')
    return name


def _check_parent(parent_id, moving: Node | None = None) -> Node | None:
    if parent_id in (None, "", 0):
        return None
    parent = get(int(parent_id))
    if parent.kind != "collection":
        raise ApiError("Só dá para guardar dentro de uma coleção.")
    n = parent
    while moving is not None and n is not None:
        if n.id == moving.id:
            raise ApiError("Não dá para colocar uma coleção dentro dela mesma.")
        n = n.parent
    return parent


def _check_unique(parent: Node | None, name: str, skip: int | None = None) -> None:
    q = Node.query.filter(func.lower(Node.name) == name.lower(),
                          Node.parent_id == parent.id if parent else Node.parent_id.is_(None))
    if skip:
        q = q.filter(Node.id != skip)
    if q.first():
        raise ApiError("Já existe um item com esse nome aqui.", 409)


def create(body: dict) -> dict:
    """Só no app. O álbum aparece no OneDrive quando ganhar a primeira foto."""
    kind = body.get("kind")
    if kind not in KINDS:
        raise ApiError("Escolha coleção ou álbum.")
    name = _clean_name(body.get("name"))
    parent = _check_parent(body.get("parentId"))
    _check_unique(parent, name)
    node = Node(name=name, kind=kind, parent=parent)
    db.session.add(node)
    db.session.commit()
    return summarize([node])[0]


def update(node_id: int, body: dict) -> dict:
    """Renomear e mudar de lugar mexem só no app (o Graph não renomeia álbum: lá fica o nome antigo)."""
    node = get(node_id)
    if "name" in body:
        name = _clean_name(body["name"])
        if name != node.name:
            _check_unique(node.parent, name, skip=node.id)
            node.name = name
    if "parentId" in body:
        parent = _check_parent(body["parentId"], moving=node)
        _check_unique(parent, node.name, skip=node.id)
        node.parent = parent
    db.session.commit()
    return summarize([node])[0]


def delete(node_id: int) -> None:
    """Apaga o álbum ou a coleção; as fotos continuam nas pastas."""
    node = get(node_id)
    if node.children:
        raise ApiError("Esvazie a coleção antes de apagar.", 409)
    AlbumPhoto.query.filter(AlbumPhoto.node_id == node.id).delete()
    db.session.delete(node)
    db.session.commit()


def reorder(parent_id, ids) -> dict:
    """Guarda a ordem de coleções e álbuns de um nível (só no app)."""
    kids = {n.id: n for n in Node.query.filter(Node.parent_id == parent_id if parent_id else Node.parent_id.is_(None))}
    if not isinstance(ids, list) or set(ids) != set(kids):
        raise ApiError("A lista não bate com o que está neste lugar. Recarregue e tente de novo.", 400)
    for i, node_id in enumerate(ids):
        kids[node_id].position = i
    db.session.commit()
    return {"changed": len(ids)}
