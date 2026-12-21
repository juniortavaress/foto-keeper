"""Importa do OneDrive (só lê): as pastas viram o espelho de Pastas e os álbuns de fotos viram álbuns do app.

- Pode rodar de novo: atualiza pelo id do OneDrive e não apaga nada do app.
- Álbum do OneDrive com alguma foto da pasta espelhada entra na raiz de Álbuns; os outros ficam de fora.
- Fotos e vídeos (HEIF reconhecido pela extensão). Não são baixados: a miniatura vem do OneDrive na primeira vez que aparece.
"""
import logging
import re
import secrets
import threading
from collections import Counter
from datetime import datetime, timezone

from flask import current_app

from app.core.errors import ApiError
from app.core.extensions import db
from app.models import AlbumPhoto, Folder, Node, Photo
from app.services.onedrive import account, graph
from app.services.onedrive.change_log import record

log = logging.getLogger(__name__)

FIELDS = "id,name,size,folder,file,image,photo,video,fileSystemInfo"
# O OneDrive às vezes manda HEIF como application/octet-stream: reconhece pela extensão.
IMAGE_EXTS = {"heic": "image/heic", "heif": "image/heif"}


def media_mime(item: dict) -> str | None:
    """Tipo do arquivo se for foto ou vídeo; None para o resto (fica de fora)."""
    mime = (item.get("file") or {}).get("mimeType") or ""
    if mime.startswith(("image/", "video/")):
        return mime
    return IMAGE_EXTS.get(item["name"].rsplit(".", 1)[-1].lower())


def change_root(path: str, background: bool = True) -> dict:
    """Troca a pasta mãe e importa a partir dela. Fotos que seguem dentro dela mantêm favorita e álbuns;
    as que ficam fora saem do app (no OneDrive nada muda)."""
    path = (path or "").strip("/")
    if not path:
        raise ApiError("Escolha uma pasta.", 400)
    acc = account.current()
    if acc.import_state == "running":
        raise ApiError("A importação já está rodando.", 409)
    graph.get_json(account.token(), f"/me/drive/root:/{graph.quote_path(path)}?$select=id")  # existe?
    old = account.root_path()
    acc.root_path, acc.delta_link = path, None
    record("change_root", f'Pasta mãe trocada de "{old}" para "{path}"')
    db.session.commit()
    return start(background, prune=True)


def start(background: bool = True, prune: bool = False) -> dict:
    acc = account.current()
    if not acc.refresh_token:
        raise ApiError("Conecte o OneDrive primeiro.", 409)
    if acc.import_state == "running":
        raise ApiError("A importação já está rodando.", 409)
    acc.import_state, acc.import_message = "running", "Começando…"
    db.session.commit()
    if background:
        app = current_app._get_current_object()
        threading.Thread(target=_run_in, args=(app, prune), daemon=True).start()
    else:
        run(prune)
    return account.status()


def _run_in(app, prune=False) -> None:
    with app.app_context():
        run(prune)


def _progress(message: str) -> None:
    account.current().import_message = message
    db.session.commit()


def run(prune: bool = False) -> None:
    try:
        counts = Counter()
        token = account.token()
        root = graph.get_json(token, f"/me/drive/root:/{graph.quote_path(account.root_path())}")
        by_key = {}
        _folder_contents(token, root["id"], None, [], counts, by_key)
        if prune:
            _prune(counts)
        _progress("Lendo os álbuns de fotos…")
        _albums(account.token(), counts, by_key)
        acc = account.current()
        acc.import_state, acc.imported_at = "done", datetime.now(timezone.utc)
        acc.import_message = (f"{counts['photos']} fotos, "
                              + (f"{counts['videos']} vídeo{'s' if counts['videos'] > 1 else ''}, " if counts["videos"] else "")
                              + f"{counts['folders']} pastas e {counts['albums']} álbuns"
                              + (f". {counts['skipped']} arquivos que não são foto nem vídeo ficaram de fora" if counts["skipped"] else "")
                              + ".")
        db.session.commit()
    except Exception as e:  # noqa: BLE001 - qualquer falha vira mensagem na tela
        db.session.rollback()
        log.exception("importação do OneDrive falhou")
        acc = account.current()
        acc.import_state = "error"
        acc.import_message = e.message if isinstance(e, ApiError) else "A importação parou por um erro. Tente de novo."
        db.session.commit()


def _folder_contents(token, item_id, folder, path, counts, by_key) -> None:
    """Lê uma pasta: guarda as fotos dela e desce nas subpastas."""
    _progress(f"Lendo {'/'.join(path) or 'a pasta principal'}…")
    kids = graph.get_all(token, f"/me/drive/items/{item_id}/children?$top=999&$select={FIELDS}")
    for f in (k for k in kids if "file" in k):
        if not media_mime(f):
            counts["skipped"] += 1
            continue
        photo = _photo(f, folder)
        counts.setdefault("seen_photos", set()).add(photo.id)
        by_key.setdefault((photo.filename, photo.size), photo)
        counts["videos" if photo.duration_ms is not None else "photos"] += 1
    db.session.commit()
    for item in (k for k in kids if "folder" in k):
        child = Folder.query.filter_by(onedrive_id=item["id"]).first()
        if child is None:
            child = Folder(onedrive_id=item["id"])
            db.session.add(child)
        child.name, child.parent = item["name"], folder
        db.session.flush()
        counts["folders"] += 1
        counts.setdefault("seen_folders", set()).add(child.id)
        _folder_contents(token, item["id"], child, [*path, item["name"]], counts, by_key)


def _prune(counts) -> None:
    """Depois de trocar a pasta mãe: tira do app as fotos e pastas que ficaram fora dela."""
    _progress("Tirando do app o que ficou fora da pasta…")
    seen_photos, seen_folders = counts.pop("seen_photos", set()), counts.pop("seen_folders", set())
    gone = Photo.query.filter(Photo.deleted_at.is_(None), Photo.id.notin_(seen_photos or {0}))
    AlbumPhoto.query.filter(AlbumPhoto.photo_id.in_(gone.with_entities(Photo.id))).delete(synchronize_session=False)
    gone.delete(synchronize_session=False)
    old = Folder.query.filter(Folder.id.notin_(seen_folders or {0}))
    old_ids = [f.id for f in old]
    if old_ids:
        # Fotos na lixeira continuam lá; só perdem a ligação com a pasta que saiu
        Photo.query.filter(Photo.folder_id.in_(old_ids)).update({"folder_id": None}, synchronize_session=False)
        Folder.query.filter(Folder.id.in_(old_ids)).update({"parent_id": None}, synchronize_session=False)
        Folder.query.filter(Folder.id.in_(old_ids)).delete(synchronize_session=False)
    db.session.commit()


def _date(text: str | None) -> datetime | None:
    if not text:
        return None
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None


# Data no nome do arquivo, como o celular grava: IMG_20250814_072733.jpg, VID-20250813-WA0001.mp4
NAME_DATE = re.compile(r"(?<!\d)(20\d{2}|19\d{2})-?(\d{2})-?(\d{2})(?:[_\- ]?(\d{2})(\d{2})(\d{2}))?")


def _plausible(dt: datetime | None) -> datetime | None:
    """Data de câmera sem relógio acertado (ex.: 1971) não vale: antes de 1990 é descartada."""
    return dt if dt and dt.year >= 1990 else None


# Só o ano no começo, para foto sem data que a pessoa datou: "2008 - gi e ju.jpg" (vira 1º de janeiro)
NAME_YEAR = re.compile(r"^((?:19|20)\d{2}) - ")


def _name_date(name: str) -> datetime | None:
    m = NAME_DATE.search(name)
    if not m:
        y = NAME_YEAR.match(name)
        return _plausible(datetime(int(y.group(1)), 1, 1, tzinfo=timezone.utc)) if y else None
    y, mo, d, h, mi, se = (int(x) if x else 0 for x in m.groups())
    try:
        return _plausible(datetime(y, mo, d, h, mi, se, tzinfo=timezone.utc))
    except ValueError:
        return None


def _photo(item: dict, folder: Folder | None) -> Photo:
    photo = Photo.query.filter_by(onedrive_item_id=item["id"]).first()
    if photo is None:
        photo = Photo(token=secrets.token_hex(8), onedrive_item_id=item["id"])
        db.session.add(photo)
    meta, video = item.get("photo") or {}, item.get("video")
    image = video or item.get("image") or {}
    fs = item.get("fileSystemInfo") or {}
    photo.filename = item["name"][:255]
    photo.size = item.get("size") or 0
    photo.width = image.get("width") or 0
    photo.height = image.get("height") or 0
    photo.mime = (media_mime(item) or "image/jpeg")[:40]
    photo.duration_ms = (video.get("duration") or 0) if video is not None else None
    # O OneDrive guarda a hora da câmera como se fosse UTC: é o mesmo "relógio de parede" do upload.
    photo.taken_at = (_plausible(_date(meta.get("takenDateTime"))) or _name_date(item["name"])
                      or _date(fs.get("lastModifiedDateTime")) or datetime.now(timezone.utc))
    camera = " ".join(x for x in (meta.get("cameraMake"), meta.get("cameraModel")) if x)
    photo.camera = camera[:120] or None
    photo.folder = folder
    db.session.flush()
    return photo


def _free_name(name: str) -> str:
    """Nome livre na raiz de Álbuns (a raiz não aceita nomes repetidos)."""
    taken = {n for (n,) in db.session.query(Node.name).filter(Node.parent_id.is_(None))}
    if name not in taken:
        return name
    i = 2
    while f"{name} ({i})" in taken:
        i += 1
    return f"{name} ({i})"


def _albums(token, counts, by_key) -> None:
    bundles = graph.get_all(token, "/me/drive/bundles?$filter=bundle/album%20ne%20null&$top=200")
    for bundle in bundles:
        _progress(f'Lendo o álbum "{bundle["name"]}"…')
        # O id da foto muda entre álbum e pasta: liga por nome + tamanho.
        items = graph.get_all(token, f"/me/drive/items/{bundle['id']}/children?$top=999&$select=name,size")
        photos = [p for p in (by_key.get((i["name"], i.get("size"))) for i in items) if p is not None]
        node = Node.query.filter_by(onedrive_album_id=bundle["id"]).first()
        if node is None:
            if not photos:
                continue  # álbum sem nenhuma foto da pasta espelhada: não entra no app
            node = Node(name=_free_name(bundle["name"][:120]), kind="album", onedrive_album_id=bundle["id"])
            db.session.add(node)
            db.session.flush()
        counts["albums"] += 1
        for p in photos:
            if not db.session.get(AlbumPhoto, (node.id, p.id)):
                db.session.add(AlbumPhoto(node_id=node.id, photo_id=p.id))
        db.session.commit()
