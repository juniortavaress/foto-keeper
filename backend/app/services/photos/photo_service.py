"""Fotos: enviar, listar, favoritar, mover, adicionar a álbum, lixeira. Cada mudança é feita no OneDrive na hora."""
import secrets
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from flask import current_app

from app.core.errors import ApiError
from app.core.storage import StorageError
from app.core.extensions import db
from app.models import AlbumPhoto, Node, Photo
from app.services.folders import folder_service as folders
from app.services.library.node_service import get as get_node
from app.services.onedrive import drive
from app.services.onedrive.change_log import record
from app.services.onedrive.hashes import hash_of
from app.services.photos import images
from app.services.photos import upload_progress as progress

VIEWS = ("all", "favorites", "loose", "trash")


def storage():
    return current_app.extensions["storage"]


def file_name(photo: Photo, size: str) -> str:
    return {"t": f"{photo.token}-t.webp", "l": f"{photo.token}-l.webp"}[size]


# Miniaturas pedidas ao OneDrive para fotos importadas (tamanho personalizado do Graph).
REMOTE_SIZES = {"t": ("c480x480", images.THUMB), "l": ("c2048x2048", images.LARGE)}


def read_file(photo: Photo, size: str, inline: bool = False) -> tuple[bytes | None, str | None]:
    """(conteúdo, None) ou (None, link). Miniatura e versão de tela: do cache do disco (fotos enviadas pelo app)
    ou o link pronto da Microsoft (fotos do OneDrive), sem baixar nem converter aqui."""
    if size == "o":
        return None, drive.download_url(photo)
    store = storage()
    try:
        return store.read(file_name(photo, size)), None
    except StorageError:
        if not photo.onedrive_item_id:
            raise ApiError("Arquivo da foto não encontrado.", 404) from None
    link = drive.thumbnail_link(photo, REMOTE_SIZES[size][0])
    if link is None:
        raise ApiError("O OneDrive não tem miniatura desta foto.", 404)
    if size == "t" or inline:
        # Passa por aqui (sem guardar) para o app poder guardar no aparelho (miniaturas e favoritas)
        return drive.fetch_link(link), None
    return None, link


THUMB_BATCH = 100  # o Graph aceita 20 por $batch: thumbnail_links divide


def _fetch_or_none(link: str) -> bytes | None:
    try:
        return drive.fetch_link(link)
    except ApiError:
        return None


def read_thumbs(ids) -> dict[int, bytes]:
    """Miniaturas de até 100 fotos de uma vez (o "baixar todas" do app): menos pedidos ao servidor e ao Graph."""
    if not isinstance(ids, list) or not ids or len(ids) > THUMB_BATCH or not all(isinstance(i, int) for i in ids):
        raise ApiError("Lista de fotos inválida.", 400)
    store, out, remote = storage(), {}, []
    for p in Photo.query.filter(Photo.id.in_(ids)).all():
        try:
            out[p.id] = store.read(file_name(p, "t"))
        except StorageError:
            if p.onedrive_item_id:
                remote.append(p)
    links = {pid: link for pid, link in drive.thumbnail_links(remote, REMOTE_SIZES["t"][0]).items() if link}
    with ThreadPoolExecutor(max_workers=8) as pool:  # só espera a Microsoft: dá para baixar várias juntas
        for pid, data in zip(links, pool.map(_fetch_or_none, links.values())):
            if data:
                out[pid] = data
    return out


def wall_clock(dt: datetime) -> str:
    """Hora da foto como o relógio da câmera mostrava (o EXIF não traz fuso), sem fuso no texto."""
    return dt.astimezone(timezone.utc).replace(tzinfo=None).isoformat()


TRASH_DAYS = 30


def card(p: Photo) -> dict:
    return {"id": p.id, "token": p.token, "takenAt": wall_clock(p.taken_at), "favorite": p.favorite,
            "w": p.width, "h": p.height,
            **({"video": True, "duration": round((p.duration_ms or 0) / 1000)} if p.duration_ms is not None else {})}


def detail(p: Photo) -> dict:
    return {
        **card(p), "filename": p.filename, "size": p.size, "mime": p.mime, "camera": p.camera,
        "deletedAt": p.deleted_at.isoformat() if p.deleted_at else None,
        "folder": {"id": p.folder_id, "path": folders.path_of(p.folder)},
        "albums": [{"id": a.id, "name": a.name} for a in sorted(p.albums, key=lambda a: a.name)],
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
    if view == "trash":
        # Dias até o OneDrive apagar de vez (a lixeira de lá guarda 30 dias)
        now = datetime.now(timezone.utc)
        return [{**card(p), "daysLeft": max(0, TRASH_DAYS - (now - p.deleted_at).days)} for p in q.all()]
    return [card(p) for p in q.all()]


def list_album(node_id: int) -> list[dict]:
    node = get_node(node_id)
    if node.kind != "album":
        raise ApiError("Coleção não tem fotos direto: abra um álbum.", 400)
    q = _alive(Photo.query.join(AlbumPhoto, AlbumPhoto.photo_id == Photo.id).filter(AlbumPhoto.node_id == node.id))
    return [card(p) for p in q.order_by(Photo.taken_at.desc(), Photo.id.desc()).all()]


def _album(node_id) -> Node:
    node = get_node(int(node_id or 0))
    if node.kind != "album":
        raise ApiError("Escolha um álbum, não uma coleção.")
    return node


def upload(folder_id, album_id, file, last_modified=None, sub_path=None, upload_id=None) -> dict:
    """Envia uma foto para uma pasta do OneDrive e, se pedir, também para um álbum. Repetida é pulada.
    sub_path ("Viagem/Dia 1"): subpastas a partir da escolhida, criadas se faltarem (envio de pasta inteira)."""
    folder = folders.get(folder_id)
    if sub_path:
        folder = folders.ensure_path(sub_path, folder, "criada no envio de pasta")
    album = _album(album_id) if album_id else None
    if file is None or not file.filename:
        raise ApiError("Escolha uma foto.")
    data = file.read()
    name = file.filename.rsplit("/", 1)[-1][:255]
    here = Photo.folder_id == folder.id if folder else Photo.folder_id.is_(None)
    same = Photo.query.filter(here, Photo.filename == name, Photo.size == len(data)).first()
    if same:
        return {"skipped": True, "photo": card(same)}
    fallback = None
    try:
        fallback = datetime.fromtimestamp(int(last_modified) / 1000, tz=timezone.utc) if last_modified else None
    except (TypeError, ValueError, OSError):
        pass
    # % para a tela: preparar 0-10, OneDrive 10-90, álbum e cache 90-100
    progress.set(upload_id, 2)
    info = images.read(data, fallback)
    progress.set(upload_id, 10)
    if "." not in name:
        name = f"{name}.{info['ext']}"
    item = drive.upload(folder, name, data, info["mime"],
                        (lambda sent, total: progress.set(upload_id, 10 + 80 * sent / total)) if upload_id else None)
    progress.set(upload_id, 90)
    photo = Photo(token=secrets.token_hex(8), filename=item.get("name", name), size=len(data),
                  width=info["width"], height=info["height"], mime=info["mime"], taken_at=info["taken_at"],
                  camera=info["camera"], folder=folder, onedrive_item_id=item["id"],
                  content_hash=hash_of(item))
    db.session.add(photo)
    db.session.flush()
    record("upload_file", f'"{photo.filename}" enviada para "{folders.path_of(folder)}"', photo_id=photo.id)
    db.session.commit()
    if album is not None:
        add_to([photo.id], album.id)
    # Só a miniatura e a versão de tela ficam no cache; o original mora no OneDrive.
    store = storage()
    store.save(file_name(photo, "l"), info["large"])
    store.save(file_name(photo, "t"), info["thumb"])
    progress.set(upload_id, 100)
    return {"skipped": False, "photo": card(photo)}


def upload_progress(upload_id: str) -> int:
    return progress.get(upload_id)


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
    """A foto fica onde está e passa a aparecer também neste álbum (só no app)."""
    node = _album(node_id)
    photos = [p for p in _photos(ids) if not _member(node.id, p.id)]
    for p in photos:
        db.session.add(AlbumPhoto(node_id=node.id, photo_id=p.id))
    db.session.commit()
    return {"changed": len(photos)}


def remove_from(ids, node_id) -> dict:
    """Tira a foto do álbum (só no app). O arquivo fica na pasta dele."""
    node = _album(node_id)
    removed = [p for p in _photos(ids) if _member(node.id, p.id)]
    for p in removed:
        db.session.delete(db.session.get(AlbumPhoto, (node.id, p.id)))
    db.session.commit()
    return {"changed": len(removed)}


def move(ids, folder_id) -> dict:
    """O arquivo troca de pasta no OneDrive. Os álbuns da foto não mudam."""
    target = folders.get(folder_id)
    here = Photo.folder_id == target.id if target else Photo.folder_id.is_(None)
    photos = [p for p in _photos(ids) if p.folder_id != (target.id if target else None)]
    taken = {p.filename.lower() for p in Photo.query.filter(here)}
    for p in photos:
        if p.filename.lower() in taken:
            raise ApiError(f'Já existe "{p.filename}" em "{folders.path_of(target)}".', 409)
    moved = 0
    try:
        for p in photos:
            old = folders.path_of(p.folder)
            drive.move_file(p, target)
            p.folder = target
            record("move_file", f'"{p.filename}" movida de "{old}" para "{folders.path_of(target)}"', photo_id=p.id)
            moved += 1
    finally:
        db.session.commit()  # guarda o que já mudou no OneDrive, mesmo se uma do meio falhar
    return {"changed": moved}


def trash(ids) -> dict:
    """Manda para a lixeira do OneDrive (some das pastas e dos álbuns lá; volta com Restaurar)."""
    photos = [p for p in _photos(ids) if p.deleted_at is None]
    stamp = datetime.now(timezone.utc)
    for p in photos:
        drive.trash_file(p)
        p.deleted_at = stamp
        p.trash_path = folders.names_of(p.folder)
        db.session.commit()
    if photos:
        record("trash", f"{_plural(len(photos))} na lixeira do OneDrive", photo_ids=[p.id for p in photos])
        db.session.commit()
    return {"changed": len(photos)}


def restore(ids) -> dict:
    photos = [p for p in _photos(ids) if p.deleted_at is not None]
    for p in photos:
        if p.trash_path is not None:
            p.folder = folders.ensure_path(p.trash_path)
        drive.restore_file(p)
        p.deleted_at = None
        p.trash_path = None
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


def set_date(ids, taken_at) -> dict:
    """Troca a data da foto. JPEG: grava no EXIF do arquivo no OneDrive (vale em qualquer lugar).
    Vídeo e outros formatos: só no app (o Graph não muda a data de dentro desses arquivos)."""
    try:
        when = datetime.fromisoformat(str(taken_at)).replace(tzinfo=timezone.utc)
    except ValueError:
        raise ApiError("Data inválida.", 400) from None
    if not 1900 <= when.year <= datetime.now().year:
        raise ApiError("Ano fora do possível.", 400)
    changed = 0
    try:
        for p in _photos(ids):
            if p.mime == "image/jpeg" and p.onedrive_item_id:
                item = drive.replace_content(p, images.with_date(drive.download(p), when), p.mime)
                p.size = item.get("size") or p.size  # o arquivo cresce um pouco; álbuns ligam por nome + tamanho
                p.content_hash = hash_of(item)  # o conteúdo mudou
                p.date_fixed, where = False, "no arquivo"
            else:
                p.date_fixed, where = True, "só no app"
            p.taken_at = when
            record("set_date", f'Data de "{p.filename}" trocada para {when:%d/%m/%Y %H:%M} ({where})', photo_id=p.id)
            changed += 1
    finally:
        db.session.commit()  # o que já mudou no OneDrive fica guardado, mesmo se uma do meio falhar
    return {"changed": changed}
