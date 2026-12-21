"""Coleções e álbuns: listar, criar, renomear, mudar de lugar e apagar (sempre anotando o que muda no OneDrive)."""
from sqlalchemy import func

from app.core.errors import ApiError
from app.core.extensions import db
from app.models import KINDS, AlbumPhoto, Node, Photo
from app.services.onedrive import drive
from app.services.onedrive.change_log import path_of, record

KIND_LABEL = {"collection": "coleção", "album": "álbum", "virtual": "álbum só de fotos"}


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


def _descendant_albums(node: Node) -> list[Node]:
    out, stack = [], [node]
    while stack:
        n = stack.pop()
        if n.kind != "collection":
            out.append(n)
        stack.extend(n.children)
    return out


def summarize(nodes: list[Node]) -> list[dict]:
    """Cartões da tela: nome, tipo, contagem e até 4 miniaturas."""
    album_ids = {n.id: [a.id for a in _descendant_albums(n)] for n in nodes}
    all_ids = sorted({i for ids in album_ids.values() for i in ids})
    covers, counts = _covers(all_ids), _counts(all_ids)
    out = []
    for n in nodes:
        ids = album_ids[n.id]
        thumbs = [t for i in ids for t in covers.get(i, [])][:4]
        item = {"id": n.id, "name": n.name, "kind": n.kind, "covers": thumbs,
                "photos": sum(counts.get(i, 0) for i in ids)}
        if n.kind == "collection":
            item["collections"] = sum(1 for c in n.children if c.kind == "collection")
            item["albums"] = len([a for a in ids if a != n.id])
        out.append(item)
    return out


def _sorted(nodes):
    # Coleções primeiro; anos (nomes numéricos) do mais novo ao mais antigo; o resto em ordem alfabética.
    def key(n):
        numeric = n.name.isdigit()
        return (n.kind != "collection", not numeric, -int(n.name) if numeric else 0, n.name.lower())
    return sorted(nodes, key=key)


def children_of(node_id: int | None) -> dict:
    node = get(node_id) if node_id else None
    kids = Node.query.filter(Node.parent_id == node_id if node_id else Node.parent_id.is_(None)).all()
    return {
        "node": ({"id": node.id, "name": node.name, "kind": node.kind, "parentId": node.parent_id,
                  "folder": path_of(node) if node.has_folder else None} if node else None),
        "path": breadcrumb(node),
        "children": summarize(_sorted(kids)),
    }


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
        raise ApiError('O nome não pode ter \\ / : * ? " < > |, porque vira pasta no OneDrive.')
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
    kind = body.get("kind")
    if kind not in KINDS:
        raise ApiError("Escolha coleção, álbum ou álbum só de fotos.")
    name = _clean_name(body.get("name"))
    parent = _check_parent(body.get("parentId"))
    _check_unique(parent, name)
    folder = drive.create_folder(name, parent) if kind != "virtual" else None
    node = Node(name=name, kind=kind, parent=parent, onedrive_folder_id=folder)
    db.session.add(node)
    db.session.flush()
    if node.has_folder:
        record("create_folder", f'Pasta "{path_of(node)}" criada', node_id=node.id, path=path_of(node))
    db.session.commit()
    return summarize([node])[0]


def update(node_id: int, body: dict) -> dict:
    node = get(node_id)
    old_path = path_of(node)
    if "name" in body:
        name = _clean_name(body["name"])
        if name != node.name:
            _check_unique(node.parent, name, skip=node.id)
            if node.has_folder:
                drive.rename_folder(node, name)
            # O Graph não deixa renomear álbum (403): o do OneDrive fica com o nome antigo.
            record("rename", f'"{node.name}" renomeado para "{name}"', node_id=node.id, name=name)
            node.name = name
    if "parentId" in body:
        parent = _check_parent(body["parentId"], moving=node)
        _check_unique(parent, node.name, skip=node.id)
        if node.has_folder and parent is not node.parent:
            drive.move_folder(node, parent)
        node.parent = parent
    if node.has_folder and path_of(node) != old_path:
        record("move_folder", f'Pasta "{old_path}" movida para "{path_of(node)}"',
               node_id=node.id, old=old_path, new=path_of(node))
    db.session.commit()
    return summarize([node])[0]


def delete(node_id: int) -> None:
    node = get(node_id)
    if node.children:
        raise ApiError("Esvazie a coleção antes de apagar.", 409)
    if node.kind == "album" and Photo.query.filter(Photo.home_id == node.id).first():
        raise ApiError("Este álbum ainda guarda fotos. Mova ou apague as fotos antes.", 409)
    if node.has_folder:
        drive.delete_folder(node)
        record("delete_folder", f'Pasta vazia "{path_of(node)}" apagada', path=path_of(node))
    if node.onedrive_album_id:
        # O Graph não apaga álbum (403): fica para a pessoa apagar no site, as fotos não somem.
        record("delete_album", f'Álbum "{node.name}" tirado do app. Apague no site do OneDrive se quiser.',
               node_id=node.id, name=node.name)
    AlbumPhoto.query.filter(AlbumPhoto.node_id == node.id).delete()
    db.session.delete(node)
    db.session.commit()
