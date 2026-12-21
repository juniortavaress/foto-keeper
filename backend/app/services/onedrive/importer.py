"""Importa do OneDrive (só leitura): pastas viram coleções e álbuns, e os álbuns de fotos são ligados.

- Pasta com subpastas = coleção; pasta só com fotos = álbum (casa das fotos).
- Álbum do OneDrive cujas fotos moram quase todas numa pasta = o álbum dessa pasta.
- Os outros (ex.: Comidas, com fotos de vários anos) = álbum só de fotos.
- Pode rodar de novo: atualiza pelo id do OneDrive e não apaga nada do app.
- As fotos não são baixadas: a miniatura vem do OneDrive na primeira vez que aparece.
"""
import logging
import secrets
import threading
from collections import Counter
from datetime import datetime, timezone

from flask import current_app

from app.core.errors import ApiError
from app.core.extensions import db
from app.models import AlbumPhoto, Node, Photo
from app.services.onedrive import account, graph

log = logging.getLogger(__name__)

FIELDS = "id,name,size,folder,file,image,photo,fileSystemInfo"
SAME_FOLDER = 0.8  # fração das fotos de um álbum numa pasta para ligar o álbum a ela


def start(background: bool = True) -> dict:
    acc = account.current()
    if not acc.refresh_token:
        raise ApiError("Conecte o OneDrive primeiro.", 409)
    if acc.import_state == "running":
        raise ApiError("A importação já está rodando.", 409)
    acc.import_state, acc.import_message = "running", "Começando…"
    db.session.commit()
    if background:
        app = current_app._get_current_object()
        threading.Thread(target=_run_in, args=(app,), daemon=True).start()
    else:
        run()
    return account.status()


def _run_in(app) -> None:
    with app.app_context():
        run()


def _progress(message: str) -> None:
    account.current().import_message = message
    db.session.commit()


def run() -> None:
    try:
        counts = Counter()
        token = account.token()
        root = graph.get_json(token, f"/me/drive/root:/{graph.quote_path(current_app.config['ONEDRIVE_ROOT'])}")
        photos_by_key = {}
        for item in _children(token, root["id"]):
            if "folder" in item:
                _folder(token, item, None, [], counts, photos_by_key)
        _progress("Lendo os álbuns de fotos…")
        _albums(account.token(), counts, photos_by_key)
        acc = account.current()
        acc.import_state, acc.imported_at = "done", datetime.now(timezone.utc)
        acc.import_message = (f"{counts['photos']} fotos, {counts['folders']} pastas e {counts['albums']} álbuns"
                              + (f" ({counts['virtual']} só de fotos)" if counts["virtual"] else "")
                              + (f". {counts['skipped']} arquivos que não são foto ficaram de fora" if counts["skipped"] else "")
                              + ".")
        db.session.commit()
    except Exception as e:  # noqa: BLE001 - qualquer falha vira mensagem na tela
        db.session.rollback()
        log.exception("importação do OneDrive falhou")
        acc = account.current()
        acc.import_state = "error"
        acc.import_message = e.message if isinstance(e, ApiError) else "A importação parou por um erro. Tente de novo."
        db.session.commit()


def _children(token: str, item_id: str) -> list[dict]:
    return graph.get_all(token, f"/me/drive/items/{item_id}/children?$top=999&$select={FIELDS}")


def _node_for_folder(item: dict, parent: Node | None, kind: str) -> Node:
    node = Node.query.filter_by(onedrive_folder_id=item["id"]).first()
    if node is None:  # pasta criada no app com o mesmo nome no mesmo lugar: adota
        node = Node.query.filter_by(parent_id=parent.id if parent else None, name=item["name"],
                                    onedrive_folder_id=None).filter(Node.kind != "virtual").first()
    if node is None:
        node = Node(name=item["name"])
        db.session.add(node)
    node.name, node.kind, node.parent, node.onedrive_folder_id = item["name"], kind, parent, item["id"]
    db.session.flush()
    return node


def _folder(token, item, parent, path, counts, photos_by_key) -> None:
    path = [*path, item["name"]]
    _progress(f"Lendo {'/'.join(path)}…")
    kids = _children(token, item["id"])
    folders = [k for k in kids if "folder" in k]
    files = [k for k in kids if "file" in k]
    node = _node_for_folder(item, parent, "collection" if folders else "album")
    counts["folders"] += 1
    for f in files:
        if not (f["file"].get("mimeType") or "").startswith("image/"):
            counts["skipped"] += 1
            continue
        # Fotos soltas numa pasta que também tem subpastas ficam sem casa (aparecem em "fora de álbum").
        photo = _photo(f, node if node.kind == "album" else None)
        photos_by_key.setdefault((photo.filename, photo.size), photo)
        counts["photos"] += 1
    db.session.commit()
    for f in folders:
        _folder(token, f, node, path, counts, photos_by_key)


def _date(text: str | None) -> datetime | None:
    if not text:
        return None
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None


def _photo(item: dict, home: Node | None) -> Photo:
    photo = Photo.query.filter_by(onedrive_item_id=item["id"]).first()
    if photo is None:
        photo = Photo(token=secrets.token_hex(8), onedrive_item_id=item["id"])
        db.session.add(photo)
    meta, image = item.get("photo") or {}, item.get("image") or {}
    fs = item.get("fileSystemInfo") or {}
    photo.filename = item["name"][:255]
    photo.size = item.get("size") or 0
    photo.width = image.get("width") or 0
    photo.height = image.get("height") or 0
    photo.mime = item["file"].get("mimeType", "image/jpeg")[:40]
    # O OneDrive guarda a hora da câmera como se fosse UTC: é o mesmo "relógio de parede" do upload.
    photo.taken_at = (_date(meta.get("takenDateTime")) or _date(fs.get("lastModifiedDateTime"))
                      or datetime.now(timezone.utc))
    camera = " ".join(x for x in (meta.get("cameraMake"), meta.get("cameraModel")) if x)
    photo.camera = camera[:120] or None
    photo.home = home
    db.session.flush()
    if home is not None and not db.session.get(AlbumPhoto, (home.id, photo.id)):
        db.session.add(AlbumPhoto(node_id=home.id, photo_id=photo.id))
    return photo


def _free_name(name: str) -> str:
    """Nome livre na raiz para um álbum só de fotos (a raiz não aceita nomes repetidos)."""
    taken = {n for (n,) in db.session.query(Node.name).filter(Node.parent_id.is_(None))}
    if name not in taken:
        return name
    i = 2
    while f"{name} ({i})" in taken:
        i += 1
    return f"{name} ({i})"


def _albums(token, counts, photos_by_key) -> None:
    bundles = graph.get_all(token, "/me/drive/bundles?$filter=bundle/album%20ne%20null&$top=200")
    for bundle in bundles:
        _progress(f'Lendo o álbum "{bundle["name"]}"…')
        items = graph.get_all(token, f"/me/drive/items/{bundle['id']}/children?$top=999&$select=name,size")
        # O id da foto muda entre álbum e pasta: liga por nome + tamanho.
        photos = [p for p in (photos_by_key.get((i["name"], i.get("size"))) for i in items) if p is not None]
        node = Node.query.filter_by(onedrive_album_id=bundle["id"]).first()
        if node is None:
            homes = Counter(p.home_id for p in photos if p.home_id)
            best = homes.most_common(1)
            folder = db.session.get(Node, best[0][0]) if best and best[0][1] >= SAME_FOLDER * len(photos) else None
            if folder is not None and folder.onedrive_album_id is None:
                node = folder
            else:
                node = Node(name=_free_name(bundle["name"][:120]), kind="virtual")
                db.session.add(node)
            node.onedrive_album_id = bundle["id"]
            db.session.flush()
        counts["albums"] += 1
        if node.kind == "virtual":
            counts["virtual"] += 1
        for p in photos:
            if not db.session.get(AlbumPhoto, (node.id, p.id)):
                db.session.add(AlbumPhoto(node_id=node.id, photo_id=p.id))
        db.session.commit()
