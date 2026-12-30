"""Traz para o app o que mudou direto no OneDrive (site, Explorador, celular), usando o "delta" do Graph.

- Na primeira vez (ou se o OneDrive pedir), lê tudo e acerta as diferenças: o que sumiu de lá sai do app.
- Depois pergunta só o que mudou desde a última vez (o link fica em onedrive_account.delta_link).
- Foto apagada lá vai para a lixeira do app; restaurada lá, sai da lixeira. Pasta apagada lá sai do app.
- Álbuns não entram aqui: o delta do Graph não fala de álbuns.
"""
import logging
import threading
from datetime import datetime, timezone

from app.core.errors import ApiError
from app.core.extensions import db
from app.models import Folder, Photo
from app.services.folders.folder_service import names_of
from app.services.onedrive import account, drive, graph, hashes
from app.services.onedrive.importer import FIELDS, _photo, media_mime

log = logging.getLogger(__name__)
_lock = threading.Lock()  # uma sincronização por vez


def run() -> dict:
    """Sincroniza e devolve {"changed": n}. Sem conta ligada, sem pasta mãe ou com importação rodando, não faz nada."""
    acc = account.current()
    if not acc.refresh_token or not acc.root_path or acc.import_state == "running" or not _lock.acquire(blocking=False):
        return {"changed": 0}
    try:
        try:
            return {"changed": _sync(acc)}
        except ApiError:
            if not acc.delta_link:
                raise
            # Link velho (o OneDrive esquece depois de um tempo): lê tudo de novo
            db.session.rollback()
            acc.delta_link = None
            return {"changed": _sync(acc)}
    finally:
        _lock.release()


def _sync(acc) -> int:
    token, root = account.token(), drive.folder_id(None)
    full = not acc.delta_link
    url = acc.delta_link or f"/me/drive/items/{root}/delta?$select={FIELDS},parentReference,deleted"
    items, link = [], None
    while url:
        page = graph.get_json(token, url)
        items.extend(page.get("value", []))
        url, link = page.get("@odata.nextLink"), page.get("@odata.deltaLink") or link
    changed = _apply(items, root, full)
    acc.delta_link = link
    db.session.commit()
    try:
        hashes.fill_missing()
        db.session.commit()
    except ApiError:  # o hash é um extra: se falhar, tenta na próxima, sem derrubar a sincronização
        db.session.rollback()
    return changed


def _parent(item: dict, root: str):
    """(achou, pasta): pasta do app onde o item está; achou=False se está fora do espelho."""
    pid = (item.get("parentReference") or {}).get("id")
    if pid == root:
        return True, None
    folder = Folder.query.filter_by(onedrive_id=pid).first()
    return folder is not None, folder


def _apply(items: list[dict], root: str, full: bool) -> int:
    now = datetime.now(timezone.utc)
    changed = 0
    live = [i for i in items if not i.get("deleted") and i.get("id") != root]
    gone_ids = {i["id"] for i in items if i.get("deleted")}

    # Pastas: em rodadas, para a pasta de cima existir antes da de dentro
    pending = [i for i in live if "folder" in i]
    seen_folders = set()
    while pending:
        left = []
        for item in pending:
            found, parent = _parent(item, root)
            if not found:
                left.append(item)
                continue
            folder = Folder.query.filter_by(onedrive_id=item["id"]).first()
            parent_id = parent.id if parent else None
            if folder is None:
                db.session.add(Folder(onedrive_id=item["id"], name=item["name"], parent=parent))
                changed += 1
            elif folder.name != item["name"] or folder.parent_id != parent_id:
                folder.name, folder.parent = item["name"], parent
                changed += 1
            db.session.flush()
            seen_folders.add(item["id"])
        if len(left) == len(pending):
            gone_ids |= {i["id"] for i in left}  # pai fora do espelho: a pasta saiu dele
            break
        pending = left

    # Fotos
    seen_photos = set()
    for item in (i for i in live if "file" in i):
        if not media_mime(item):
            continue
        found, parent = _parent(item, root)
        if not found:
            gone_ids.add(item["id"])
            continue
        seen_photos.add(item["id"])
        photo = Photo.query.filter_by(onedrive_item_id=item["id"]).first()
        if photo is None:
            _photo(item, parent)
            changed += 1
            continue
        # O arquivo pode ter sido editado direto lá: o hash acompanha o conteúdo
        photo.content_hash, photo.size = hashes.hash_of(item), item.get("size") or photo.size
        parent_id = parent.id if parent else None
        if photo.folder_id != parent_id or photo.filename != item["name"][:255]:
            photo.folder, photo.filename = parent, item["name"][:255]
            changed += 1
        if photo.deleted_at is not None:  # restaurada direto no OneDrive
            photo.deleted_at, photo.trash_path = None, None
            changed += 1

    # Leitura completa: o que o app tem e não veio de lá também sumiu
    if full and (seen_folders or seen_photos):
        gone_ids |= {f.onedrive_id for f in Folder.query.all() if f.onedrive_id not in seen_folders}
        gone_ids |= {p.onedrive_item_id for p in Photo.query.filter(Photo.deleted_at.is_(None)).all()
                     if p.onedrive_item_id not in seen_photos}

    changed += _remove(gone_ids - seen_folders - seen_photos, now)
    return changed


def _remove(ids: set, now) -> int:
    """Fotos apagadas lá vão para a lixeira do app; pastas apagadas lá saem (as fotos sobem de pasta)."""
    changed = 0
    for photo in Photo.query.filter(Photo.onedrive_item_id.in_(ids), Photo.deleted_at.is_(None)).all():
        photo.deleted_at, photo.trash_path = now, names_of(photo.folder)
        changed += 1
    folders = Folder.query.filter(Folder.onedrive_id.in_(ids)).all()
    # As mais fundas primeiro
    for folder in sorted(folders, key=lambda f: -len(names_of(f).split("/"))):
        for photo in Photo.query.filter(Photo.folder_id == folder.id).all():
            if photo.deleted_at is None:
                photo.deleted_at = now
            photo.trash_path = photo.trash_path or names_of(folder)
            photo.folder_id = folder.parent_id
        for child in list(folder.children):
            child.parent_id = folder.parent_id
        db.session.flush()
        db.session.delete(folder)
        db.session.flush()
        changed += 1
    return changed
