"""Pastas: o espelho exato dos arquivos do OneDrive. Tudo que muda aqui muda lá na hora."""
from datetime import datetime, timezone

from flask import current_app
from sqlalchemy import func

from app.core.errors import ApiError
from app.core.extensions import db
from app.models import Folder, Photo
from app.services.onedrive import account, drive
from app.services.onedrive.change_log import record
from app.services.photos import upload_progress as progress

BAD_CHARS = '\\/:*?"<>|'


def root_name() -> str:
    return (account.root_path() or "").rsplit("/", 1)[-1]


def get(folder_id) -> Folder | None:
    """None = a raiz (pasta espelhada)."""
    if folder_id in (None, "", 0):
        return None
    folder = db.session.get(Folder, int(folder_id))
    if folder is None:
        raise ApiError("Pasta não encontrada.", 404)
    return folder


def chain(folder: Folder | None) -> list[Folder]:
    out = []
    while folder is not None:
        out.append(folder)
        folder = folder.parent
    return list(reversed(out))


def path_of(folder: Folder | None) -> str:
    """Caminho como no OneDrive, a partir da pasta espelhada (ex.: Fotos/2026/Galeria)."""
    return "/".join([root_name(), *(f.name for f in chain(folder))])


def breadcrumb(folder: Folder | None) -> list[dict]:
    return [{"id": f.id, "name": f.name} for f in chain(folder)]


def _children(folder: Folder | None) -> list[Folder]:
    q = Folder.query.filter(Folder.parent_id == folder.id if folder else Folder.parent_id.is_(None))
    # Primeiro a ordem que a pessoa arrastou; sem ordem: anos do mais novo ao mais antigo, o resto por nome.
    return sorted(q.all(), key=lambda f: (f.position is None, f.position or 0, not f.name.isdigit(),
                                          -int(f.name) if f.name.isdigit() else 0, f.name.lower()))


def _counts(ids: list[int]) -> tuple[dict, dict]:
    """Fotos direto em cada pasta e subpastas de cada uma."""
    if not ids:
        return {}, {}
    photos = dict(db.session.query(Photo.folder_id, func.count()).filter(
        Photo.folder_id.in_(ids), Photo.deleted_at.is_(None)).group_by(Photo.folder_id).all())
    subs = dict(db.session.query(Folder.parent_id, func.count()).filter(
        Folder.parent_id.in_(ids)).group_by(Folder.parent_id).all())
    return photos, subs


def _covers(ids: list[int]) -> dict[int, list[int]]:
    """Capa de cada pasta: até 4 fotos mais recentes dela ou das subpastas."""
    if not ids:
        return {}
    # Duas consultas no total (uma por pasta ficava lenta com o banco longe): a árvore e as 4 mais novas de cada pasta.
    kids: dict = {}
    for fid, parent in db.session.query(Folder.id, Folder.parent_id):
        kids.setdefault(parent, []).append(fid)
    owner: dict[int, int] = {}  # pasta (ou subpasta) -> pasta do cartão
    for top in ids:
        todo = [top]
        while todo:
            f = todo.pop()
            owner[f] = top
            todo.extend(kids.get(f, []))
    rank = func.row_number().over(partition_by=Photo.folder_id, order_by=Photo.taken_at.desc()).label("rank")
    newest = (db.session.query(Photo.id, Photo.folder_id, Photo.taken_at, rank)
              .filter(Photo.folder_id.in_(list(owner)), Photo.deleted_at.is_(None)).subquery())
    picked: dict[int, list] = {}
    for pid, fid, taken, _ in db.session.query(newest).filter(newest.c.rank <= 4):
        picked.setdefault(owner[fid], []).append((taken, pid))
    return {top: [pid for _, pid in sorted(picked.get(top, []), reverse=True)[:4]] for top in ids}


def children_of(folder_id) -> dict:
    from app.services.photos.photo_service import card  # photo_service também usa este módulo
    folder = get(folder_id)
    kids = _children(folder)
    photos, subs = _counts([f.id for f in kids])
    files = (Photo.query.filter(Photo.folder_id == folder.id if folder else Photo.folder_id.is_(None),
                                Photo.deleted_at.is_(None))
             .order_by(Photo.taken_at.desc(), Photo.id.desc()).all())
    covers = _covers([f.id for f in kids])
    return {
        "folder": {"id": folder.id, "name": folder.name, "parentId": folder.parent_id, "contents": contents(folder)} if folder else None,
        "path": breadcrumb(folder),
        "fullPath": path_of(folder),
        "folders": [{"id": f.id, "name": f.name, "photos": photos.get(f.id, 0), "folders": subs.get(f.id, 0),
                     "covers": covers.get(f.id, [])} for f in kids],
        "photos": [card(p) for p in files],
    }


def tree() -> list[dict]:
    """Árvore de pastas (para escolher para onde mover ou enviar)."""
    by_parent: dict = {}
    for f in Folder.query.all():
        by_parent.setdefault(f.parent_id, []).append(f)

    def build(pid):
        kids = sorted(by_parent.get(pid, []), key=lambda f: (not f.name.isdigit(), -int(f.name) if f.name.isdigit() else 0, f.name.lower()))
        return [{"id": f.id, "name": f.name, "children": build(f.id)} for f in kids]
    return build(None)


def clean_name(name) -> str:
    name = (name or "").strip() if isinstance(name, str) else ""
    if not name:
        raise ApiError("Dê um nome.")
    if len(name) > 255:
        raise ApiError("Nome muito longo.")
    if any(c in name for c in BAD_CHARS) or name.endswith("."):
        raise ApiError('O nome não pode ter \\ / : * ? " < > | nem terminar com ponto.')
    return name


def _check_unique(parent: Folder | None, name: str, skip: int | None = None) -> None:
    q = Folder.query.filter(func.lower(Folder.name) == name.lower(),
                            Folder.parent_id == parent.id if parent else Folder.parent_id.is_(None))
    if skip:
        q = q.filter(Folder.id != skip)
    if q.first():
        raise ApiError("Já existe uma pasta com esse nome aqui.", 409)


def _summary(f: Folder) -> dict:
    return {"id": f.id, "name": f.name, "parentId": f.parent_id, "path": path_of(f)}


def names_of(folder: Folder | None) -> str:
    """Caminho abaixo da pasta espelhada ("2026/Viagem"; vazio = raiz)."""
    return "/".join(f.name for f in chain(folder))


def ensure_path(names: str | None, base: Folder | None = None, note: str = "recriada para restaurar foto") -> Folder | None:
    """Acha a pasta pelo caminho (a partir de base), criando no OneDrive o que faltar."""
    folder = base
    for name in filter(None, (names or "").split("/")):
        name = clean_name(name)
        found = Folder.query.filter(func.lower(Folder.name) == name.lower(),
                                    Folder.parent_id == folder.id if folder else Folder.parent_id.is_(None)).first()
        if found is None:
            found = Folder(name=name, parent=folder, onedrive_id=drive.create_folder(name, folder))
            db.session.add(found)
            record("create_folder", f'Pasta "{path_of(found)}" {note}')
        folder = found
    return folder


def create(body: dict) -> dict:
    name = clean_name(body.get("name"))
    parent = get(body.get("parentId"))
    _check_unique(parent, name)
    folder = Folder(name=name, parent=parent, onedrive_id=drive.create_folder(name, parent))
    db.session.add(folder)
    record("create_folder", f'Pasta "{path_of(folder)}" criada')
    db.session.commit()
    return _summary(folder)


def update(folder_id: int, body: dict) -> dict:
    folder = get(folder_id)
    if folder is None:
        raise ApiError("A pasta principal não muda por aqui.", 422)
    old = path_of(folder)
    if "name" in body:
        name = clean_name(body["name"])
        if name != folder.name:
            _check_unique(folder.parent, name, skip=folder.id)
            drive.rename_folder(folder, name)
            folder.name = name
    if "parentId" in body:
        parent = get(body["parentId"])
        if parent is not None and any(f.id == folder.id for f in chain(parent)):
            raise ApiError("Não dá para colocar uma pasta dentro dela mesma.")
        if (parent.id if parent else None) != folder.parent_id:
            _check_unique(parent, folder.name, skip=folder.id)
            drive.move_folder(folder, parent)
            folder.parent = parent
    if path_of(folder) != old:
        record("move_folder", f'Pasta "{old}" agora é "{path_of(folder)}"')
    db.session.commit()
    return _summary(folder)


def _subtree(folder: Folder) -> list[Folder]:
    """A pasta e todas as de dentro, as mais fundas primeiro (ordem para apagar). Uma consulta só para a árvore."""
    kids: dict = {}
    for f in Folder.query.all():
        kids.setdefault(f.parent_id, []).append(f)

    def walk(f):
        out = []
        for child in kids.get(f.id, []):
            out.extend(walk(child))
        out.append(f)
        return out
    return walk(folder)


def contents(folder: Folder) -> dict:
    """Quanto vai junto se a pasta for apagada: fotos (fora da lixeira) e subpastas, em qualquer nível."""
    ids = [f.id for f in _subtree(folder)]
    photos = Photo.query.filter(Photo.folder_id.in_(ids), Photo.deleted_at.is_(None)).count()
    return {"photos": photos, "folders": len(ids) - 1}


def delete(folder_id: int, with_photos: bool = False, op_id: str | None = None) -> None:
    """Apaga a pasta. Com fotos ou subpastas, só com with_photos: as fotos vão uma a uma para a lixeira
    (assim cada uma volta para o lugar dela ao restaurar, recriando a pasta)."""
    folder = get(folder_id)
    if folder is None:
        raise ApiError("A pasta principal não pode ser apagada.", 422)
    tree = _subtree(folder)
    ids = [f.id for f in tree]
    active = Photo.query.filter(Photo.folder_id.in_(ids), Photo.deleted_at.is_(None)).all()
    if (active or len(tree) > 1) and not with_photos:
        raise ApiError("A pasta não está vazia. Confirme para mandar as fotos para a lixeira junto.", 409)
    stamp = datetime.now(timezone.utc)
    for n, photo in enumerate(active):
        progress.set(op_id, 95 * n / len(active), f"{n + 1}/{len(active)}")
        drive.trash_file(photo)
        photo.deleted_at = stamp
        photo.trash_path = names_of(photo.folder)
        db.session.commit()
    # As da lixeira (de antes ou de agora) sobem para fora da pasta; o trash_path guarda o caminho
    for f in tree:
        Photo.query.filter(Photo.folder_id == f.id, Photo.trash_path.is_(None)).update({"trash_path": names_of(f)})
    Photo.query.filter(Photo.folder_id.in_(ids)).update({"folder_id": folder.parent_id})
    progress.set(op_id, 95, "pasta")
    drive.delete_folder(folder)  # leva as subpastas junto
    what = f" com {len(active)} foto(s) para a lixeira" if active else ""
    record("delete_folder", f'Pasta "{path_of(folder)}" apagada{what}')
    for f in tree:
        db.session.delete(f)
        db.session.flush()
    db.session.commit()
    progress.set(op_id, 100, "pronto")


def delete_progress(op_id: str) -> dict:
    return progress.get_step(op_id)


def reorder(parent_id, ids) -> dict:
    """Guarda a ordem das pastas de um nível (só no app: o OneDrive não tem ordem)."""
    parent = get(parent_id)
    kids = {f.id: f for f in _children(parent)}
    if not isinstance(ids, list) or set(ids) != set(kids):
        raise ApiError("A lista não bate com as pastas deste lugar. Recarregue e tente de novo.", 400)
    for i, folder_id in enumerate(ids):
        kids[folder_id].position = i
    db.session.commit()
    return {"changed": len(ids)}
