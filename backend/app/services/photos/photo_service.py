"""Fotos: enviar, listar, favoritar, mover, adicionar a álbum, lixeira. Cada mudança é feita no OneDrive na hora."""
import secrets
from datetime import datetime, timezone

from flask import current_app

from app.core.errors import ApiError
from app.core.storage import StorageError
from app.core.extensions import db
from app.models import AlbumPhoto, Node, Photo
from app.services.library.node_service import breadcrumb, get as get_node
from app.services.onedrive import drive
from app.services.onedrive.change_log import path_of, record
from app.services.photos import images

VIEWS = ("all", "favorites", "loose", "trash")


def storage():
    return current_app.extensions["storage"]


def file_name(photo: Photo, size: str) -> str:
    return {"t": f"{photo.token}-t.webp", "l": f"{photo.token}-l.webp"}[size]


# Miniaturas pedidas ao OneDrive para fotos importadas (tamanho personalizado do Graph).
REMOTE_SIZES = {"t": ("c480x480", images.THUMB), "l": ("c2048x2048", images.LARGE)}


def read_file(photo: Photo, size: str) -> tuple[bytes | None, str | None]:
    """(conteúdo, None) ou (None, link do OneDrive para baixar o original). Imagens vêm do cache ou do OneDrive."""
    if size == "o":
        return None, drive.download_url(photo)
    store = storage()
    try:
        return store.read(file_name(photo, size)), None
    except StorageError:
        if not photo.onedrive_item_id:
            raise ApiError("Arquivo da foto não encontrado.", 404) from None
    custom, limit = REMOTE_SIZES[size]
    data = drive.thumbnail(photo, custom)
    if data is None:
        raise ApiError("O OneDrive não tem miniatura desta foto.", 404)
    data = images.preview(data, limit)
    store.save(file_name(photo, size), data)
    return data, None


def wall_clock(dt: datetime) -> str:
    """Hora da foto como o relógio da câmera mostrava (o EXIF não traz fuso), sem fuso no texto."""
    return dt.astimezone(timezone.utc).replace(tzinfo=None).isoformat()


def card(p: Photo) -> dict:
    return {"id": p.id, "token": p.token, "takenAt": wall_clock(p.taken_at), "favorite": p.favorite,
            "w": p.width, "h": p.height}


def detail(p: Photo) -> dict:
    return {
        **card(p), "filename": p.filename, "size": p.size, "mime": p.mime, "camera": p.camera,
        "deletedAt": p.deleted_at.isoformat() if p.deleted_at else None,
        "home": ({"id": p.home.id, "name": p.home.name, "folder": path_of(p.home)} if p.home else None),
        "albums": [{"id": a.id, "name": a.name, "kind": a.kind} for a in sorted(p.albums, key=lambda a: a.name)],
        "path": breadcrumb(p.home),
        # Indicativo da tela: está no OneDrive? a versão de tela já está guardada aqui?
        "inOneDrive": bool(p.onedrive_item_id),
        "cached": storage().has(file_name(p, "l")),
    }


def get(photo_id: int) -> Photo:
    photo = db.session.get(Photo, photo_id)
    if photo is None:
        raise ApiError("Foto não encontrada.", 404)
    return photo


def _alive(q):
    return q.filter(Photo.deleted_at.is_(None))


def list_view(view: str) -> list[dict]:
    if view not in VIEWS:
        raise ApiError("Lista desconhecida.", 404)
    q = Photo.query
    if view == "trash":
        q = q.filter(Photo.deleted_at.isnot(None)).order_by(Photo.deleted_at.desc())
    else:
        q = _alive(q)
        if view == "favorites":
            q = q.filter(Photo.favorite.is_(True))
        elif view == "loose":
            q = q.filter(~Photo.id.in_(db.session.query(AlbumPhoto.photo_id)))
        q = q.order_by(Photo.taken_at.desc(), Photo.id.desc())
    return [card(p) for p in q.all()]


def list_album(node_id: int) -> list[dict]:
    node = get_node(node_id)
    if node.kind == "collection":
        raise ApiError("Coleção não tem fotos direto: abra um álbum.", 400)
    q = _alive(Photo.query.join(AlbumPhoto, AlbumPhoto.photo_id == Photo.id).filter(AlbumPhoto.node_id == node.id))
    return [card(p) for p in q.order_by(Photo.taken_at.desc(), Photo.id.desc()).all()]


def _folder_album(node_id) -> Node:
    node = get_node(int(node_id))
    if node.kind != "album":
        raise ApiError("Fotos novas vão para um álbum com pasta (não para coleção nem para álbum só de fotos).")
    return node


def upload(node_id: int, file, last_modified=None) -> dict:
    """Envia uma foto para a pasta de um álbum no OneDrive. Repetida (mesmo nome e tamanho) é pulada."""
    album = _folder_album(node_id)
    if file is None or not file.filename:
        raise ApiError("Escolha uma foto.")
    data = file.read()
    name = file.filename.rsplit("/", 1)[-1][:255]
    same = Photo.query.filter(Photo.home_id == album.id, Photo.filename == name, Photo.size == len(data)).first()
    if same:
        return {"skipped": True, "photo": card(same)}
    fallback = None
    try:
        fallback = datetime.fromtimestamp(int(last_modified) / 1000, tz=timezone.utc) if last_modified else None
    except (TypeError, ValueError, OSError):
        pass
    info = images.read(data, fallback)
    if "." not in name:
        name = f"{name}.{info['ext']}"
    item = drive.upload(album, name, data, info["mime"])
    photo = Photo(token=secrets.token_hex(8), filename=item.get("name", name), size=len(data),
                  width=info["width"], height=info["height"], mime=info["mime"], taken_at=info["taken_at"],
                  camera=info["camera"], home=album, onedrive_item_id=item["id"])
    db.session.add(photo)
    db.session.flush()
    drive.add_to_album(album, [photo])
    db.session.add(AlbumPhoto(node_id=album.id, photo_id=photo.id))
    record("upload_file", f'"{photo.filename}" enviada para "{path_of(album)}"', photo_id=photo.id)
    db.session.commit()
    # Só a miniatura e a versão de tela ficam no cache; o original mora no OneDrive.
    store = storage()
    store.save(file_name(photo, "l"), info["large"])
    store.save(file_name(photo, "t"), info["thumb"])
    return {"skipped": False, "photo": card(photo)}


def _photos(ids) -> list[Photo]:
    if not isinstance(ids, list) or not ids or not all(isinstance(i, int) for i in ids):
        raise ApiError("Escolha ao menos uma foto.")
    photos = Photo.query.filter(Photo.id.in_(ids)).all()
    if len(photos) != len(set(ids)):
        raise ApiError("Alguma foto não existe mais.", 404)
    return photos


def _plural(n: int) -> str:
    return "1 foto" if n == 1 else f"{n} fotos"


def set_favorite(ids, value) -> dict:
    """Favorita só no app: o Graph não mostra nem muda as favoritas do OneDrive."""
    photos = _photos(ids)
    value = bool(value)
    changed = [p for p in photos if p.favorite != value]
    for p in changed:
        p.favorite = value
    db.session.commit()
    return {"changed": len(changed)}


def _member(node_id: int, photo_id: int) -> bool:
    return db.session.get(AlbumPhoto, (node_id, photo_id)) is not None


def add_to(ids, node_id) -> dict:
    """A foto fica onde está e passa a aparecer também neste álbum (lá no OneDrive também)."""
    node = get_node(int(node_id or 0))
    if node.kind == "collection":
        raise ApiError("Escolha um álbum, não uma coleção.")
    photos = [p for p in _photos(ids) if not _member(node.id, p.id)]
    if photos:
        drive.add_to_album(node, photos)
    for p in photos:
        db.session.add(AlbumPhoto(node_id=node.id, photo_id=p.id))
    if photos:
        record("add_to_album", f'{_plural(len(photos))} no álbum "{node.name}"',
               photo_ids=[p.id for p in photos], album_id=node.id)
    db.session.commit()
    return {"changed": len(photos)}


def remove_from(ids, node_id) -> dict:
    """Tira a foto de um álbum que não é a pasta dela (a foto continua existindo)."""
    node = get_node(int(node_id or 0))
    photos = _photos(ids)
    if any(p.home_id == node.id for p in photos):
        raise ApiError("Este é o álbum da pasta da foto: para tirar daqui, mova para outro álbum.")
    removed = [p for p in photos if _member(node.id, p.id)]
    if removed:
        drive.remove_from_album(node, removed)
    for p in removed:
        db.session.delete(db.session.get(AlbumPhoto, (node.id, p.id)))
    if removed:
        record("remove_from_album", f'{_plural(len(removed))} fora do álbum "{node.name}"',
               photo_ids=[p.id for p in removed], album_id=node.id)
    db.session.commit()
    return {"changed": len(removed)}


def move(ids, node_id) -> dict:
    """O arquivo troca de pasta no OneDrive: sai do álbum antigo e entra no novo."""
    target = get_node(int(node_id or 0))
    if target.kind != "album":
        raise ApiError("Só dá para mover para um álbum com pasta. Para álbum só de fotos, use Adicionar.")
    photos = [p for p in _photos(ids) if p.home_id != target.id]
    clash = {(p.filename, p.size) for p in Photo.query.filter(Photo.home_id == target.id)}
    for p in photos:
        if (p.filename, p.size) in clash:
            raise ApiError(f'"{p.filename}" já existe em "{target.name}".', 409)
    moved = []
    try:
        for p in photos:
            old = p.home
            drive.move_file(p, target)
            if old is not None and _member(old.id, p.id):
                drive.remove_from_album(old, [p])
                db.session.delete(db.session.get(AlbumPhoto, (old.id, p.id)))
            record("move_file", f'"{p.filename}" movida de "{path_of(old)}" para "{path_of(target)}"',
                   photo_id=p.id, old=path_of(old), new=path_of(target))
            p.home = target
            moved.append(p)
    finally:
        # Salva o que já mudou no OneDrive, mesmo se uma foto do meio falhar.
        new = [p for p in moved if not _member(target.id, p.id)]
        if new:
            drive.add_to_album(target, new)
            for p in new:
                db.session.add(AlbumPhoto(node_id=target.id, photo_id=p.id))
        db.session.commit()
    return {"changed": len(moved)}


def trash(ids) -> dict:
    """Manda para a lixeira do OneDrive (some das pastas e dos álbuns lá; volta com Restaurar)."""
    photos = [p for p in _photos(ids) if p.deleted_at is None]
    stamp = datetime.now(timezone.utc)
    for p in photos:
        drive.trash_file(p)
        p.deleted_at = stamp
        db.session.commit()
    if photos:
        record("trash", f"{_plural(len(photos))} na lixeira do OneDrive", photo_ids=[p.id for p in photos])
        db.session.commit()
    return {"changed": len(photos)}


def restore(ids) -> dict:
    photos = [p for p in _photos(ids) if p.deleted_at is not None]
    for p in photos:
        drive.restore_file(p)
        p.deleted_at = None
        db.session.commit()
    if photos:
        record("restore", f"{_plural(len(photos))} de volta da lixeira", photo_ids=[p.id for p in photos])
        db.session.commit()
    return {"changed": len(photos)}


def empty_trash(ids=None) -> dict:
    """Tira da lixeira do app. No OneDrive elas continuam na lixeira de lá até ela esvaziar (30 dias)."""
    q = Photo.query.filter(Photo.deleted_at.isnot(None))
    if ids:
        q = q.filter(Photo.id.in_(ids))
    photos = q.all()
    names = [file_name(p, s) for p in photos for s in ("l", "t")]
    for p in photos:
        db.session.delete(p)
    db.session.commit()
    storage().delete(names)
    return {"changed": len(photos)}
