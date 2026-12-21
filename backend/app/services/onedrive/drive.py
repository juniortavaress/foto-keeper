"""Muda o OneDrive de verdade: pastas, arquivos e álbuns. Cada ação do app chama isto antes de salvar no banco."""
from flask import current_app

from app.core.errors import ApiError
from app.models import Folder, Node, Photo
from app.services.onedrive import account, graph

SMALL_UPLOAD = 4 * 1024 * 1024  # acima disto o Graph pede envio em partes
CHUNK = 5 * 320 * 1024  # partes múltiplas de 320 KB, como o Graph exige
PROGRESS_CHUNK = 2 * 320 * 1024  # partes menores quando a tela acompanha o %


def _token() -> str:
    return account.token()


def _root_id() -> str:
    path = graph.quote_path(account.root_path())
    return graph.get_json(_token(), f"/me/drive/root:/{path}?$select=id")["id"]


def folder_id(folder: Folder | None) -> str:
    """Id no OneDrive de uma pasta (a pasta espelhada quando é None)."""
    return folder.onedrive_id if folder is not None else _root_id()


def create_folder(name: str, parent: Folder | None) -> str:
    """Cria a pasta e devolve o id dela no OneDrive."""
    item = graph.call(_token(), "POST", f"/me/drive/items/{folder_id(parent)}/children",
                      {"name": name, "folder": {}, "@microsoft.graph.conflictBehavior": "fail"})
    return item["id"]


def rename_folder(folder: Folder, name: str) -> None:
    graph.call(_token(), "PATCH", f"/me/drive/items/{folder.onedrive_id}", {"name": name})


def move_folder(folder: Folder, parent: Folder | None) -> None:
    graph.call(_token(), "PATCH", f"/me/drive/items/{folder.onedrive_id}",
               {"parentReference": {"id": folder_id(parent)}})


def delete_folder(folder: Folder) -> None:
    """Vai para a lixeira do OneDrive."""
    graph.call(_token(), "DELETE", f"/me/drive/items/{folder.onedrive_id}")


def upload(folder: Folder | None, name: str, data: bytes, mime: str, on_progress=None) -> dict:
    """Envia o arquivo para a pasta. Nome repetido dá erro (não sobrescreve).
    on_progress(enviados, total): com ele, vai em partes pequenas para dar o % de verdade."""
    token, parent = _token(), folder_id(folder)
    target = f"/me/drive/items/{parent}:/{graph.quote_path(name)}:"
    chunk = PROGRESS_CHUNK if on_progress else CHUNK
    if len(data) <= (chunk if on_progress else SMALL_UPLOAD):
        return graph.call(token, "PUT", f"{target}/content?@microsoft.graph.conflictBehavior=fail",
                          raw=data, content_type=mime)
    session = graph.call(token, "POST", f"{target}/createUploadSession",
                         {"item": {"@microsoft.graph.conflictBehavior": "fail"}})
    url, item = session["uploadUrl"], {}
    for start in range(0, len(data), chunk):
        part = data[start:start + chunk]
        status, body = graph.send("PUT", url, part, {
            "Content-Range": f"bytes {start}-{start + len(part) - 1}/{len(data)}",
            "Content-Length": str(len(part))})
        if status >= 400:
            raise ApiError("O envio para o OneDrive falhou no meio. Tente de novo.", 502)
        if status in (200, 201):
            item = graph.json_loads(body)
        if on_progress:
            on_progress(start + len(part), len(data))
    return item


def download(photo: Photo) -> bytes:
    status, body = graph.send("GET", download_url(photo))
    if status >= 400:
        raise ApiError("Não deu para baixar o arquivo do OneDrive. Tente de novo.", 502)
    return body


def replace_content(photo: Photo, data: bytes, mime: str) -> dict:
    """Troca o conteúdo do arquivo (mesmo item, mesmo nome e pasta); o OneDrive relê a data da foto."""
    token, target = _token(), f"/me/drive/items/{photo.onedrive_item_id}"
    if len(data) <= SMALL_UPLOAD:
        return graph.call(token, "PUT", f"{target}/content", raw=data, content_type=mime)
    url, item = graph.call(token, "POST", f"{target}/createUploadSession", {})["uploadUrl"], {}
    for start in range(0, len(data), CHUNK):
        part = data[start:start + CHUNK]
        status, body = graph.send("PUT", url, part, {
            "Content-Range": f"bytes {start}-{start + len(part) - 1}/{len(data)}",
            "Content-Length": str(len(part))})
        if status >= 400:
            raise ApiError("O envio para o OneDrive falhou no meio. Tente de novo.", 502)
        if status in (200, 201):
            item = graph.json_loads(body)
    return item


def move_file(photo: Photo, target: Folder | None) -> None:
    graph.call(_token(), "PATCH", f"/me/drive/items/{photo.onedrive_item_id}",
               {"parentReference": {"id": folder_id(target)}, "@microsoft.graph.conflictBehavior": "fail"})


def trash_file(photo: Photo) -> None:
    """Vai para a lixeira do OneDrive (fica lá 30 dias)."""
    graph.call(_token(), "DELETE", f"/me/drive/items/{photo.onedrive_item_id}")


def restore_file(photo: Photo) -> None:
    # Volta para a pasta que o app conhece (a original pode ter sido apagada)
    graph.call(_token(), "POST", f"/me/drive/items/{photo.onedrive_item_id}/restore",
               {"parentReference": {"id": folder_id(photo.folder)}})


def add_to_album(node: Node, photos: list[Photo]) -> None:
    """Coloca as fotos no álbum do OneDrive. O álbum só nasce com a primeira foto (o Graph exige)."""
    token = _token()
    rest = list(photos)
    if not node.onedrive_album_id and rest:
        first = rest.pop(0)
        bundle = graph.call(token, "POST", "/me/drive/bundles", {
            "name": node.name, "@microsoft.graph.conflictBehavior": "rename",
            "bundle": {"album": {}}, "children": [{"id": first.onedrive_item_id}]})
        node.onedrive_album_id = bundle["id"]
    for p in rest:
        graph.call(token, "POST", f"/me/drive/bundles/{node.onedrive_album_id}/children", {"id": p.onedrive_item_id})


def remove_from_album(node: Node, photos: list[Photo]) -> None:
    """Tira do álbum (o arquivo fica). No álbum o id é outro, então acha a foto por nome + tamanho."""
    if not node.onedrive_album_id:
        return
    token = _token()
    items = graph.get_all(token, f"/me/drive/bundles/{node.onedrive_album_id}/children?$select=id,name,size")
    by_key = {(i["name"], i.get("size")): i["id"] for i in items}
    for p in photos:
        item_id = by_key.get((p.filename, p.size))
        if item_id:
            graph.call(token, "DELETE", f"/me/drive/bundles/{node.onedrive_album_id}/children/{item_id}")


def download_url(photo: Photo) -> str:
    # Sem $select: com ele o Graph às vezes não manda o link de download
    item = graph.get_json(_token(), f"/me/drive/items/{photo.onedrive_item_id}")
    if "@microsoft.graph.downloadUrl" not in item:
        raise ApiError("O OneDrive não deu o link deste arquivo. Tente de novo.", 502)
    return item["@microsoft.graph.downloadUrl"]


def thumbnail(photo: Photo, size: str) -> bytes | None:
    token = _token()
    base = f"/me/drive/items/{photo.onedrive_item_id}/thumbnails/0"
    return graph.get_bytes(token, f"{base}/{size}/content") or graph.get_bytes(token, f"{base}/large/content")
