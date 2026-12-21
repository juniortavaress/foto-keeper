"""Muda o OneDrive de verdade: pastas, arquivos e álbuns. Cada ação do app chama isto antes de salvar no banco."""
from flask import current_app

from app.core.errors import ApiError
from app.models import Node, Photo
from app.services.onedrive import account, graph

SMALL_UPLOAD = 4 * 1024 * 1024  # acima disto o Graph pede envio em partes
CHUNK = 5 * 320 * 1024  # partes múltiplas de 320 KB, como o Graph exige


def _token() -> str:
    return account.token()


def _root_id() -> str:
    path = graph.quote_path(current_app.config["ONEDRIVE_ROOT"])
    return graph.get_json(_token(), f"/me/drive/root:/{path}?$select=id")["id"]


def folder_id(node: Node | None) -> str:
    """Pasta do OneDrive de um item com pasta (a raiz espelhada quando é None)."""
    if node is None:
        return _root_id()
    if not node.onedrive_folder_id:
        raise ApiError(f'"{node.name}" ainda não tem pasta no OneDrive. Importe de novo.', 409)
    return node.onedrive_folder_id


def create_folder(name: str, parent: Node | None) -> str:
    """Cria a pasta e devolve o id dela no OneDrive."""
    item = graph.call(_token(), "POST", f"/me/drive/items/{folder_id(parent)}/children",
                      {"name": name, "folder": {}, "@microsoft.graph.conflictBehavior": "fail"})
    return item["id"]


def rename_folder(node: Node, name: str) -> None:
    graph.call(_token(), "PATCH", f"/me/drive/items/{folder_id(node)}", {"name": name})


def move_folder(node: Node, parent: Node | None) -> None:
    graph.call(_token(), "PATCH", f"/me/drive/items/{folder_id(node)}",
               {"parentReference": {"id": folder_id(parent)}})


def delete_folder(node: Node) -> None:
    graph.call(_token(), "DELETE", f"/me/drive/items/{folder_id(node)}")


def upload(node: Node, name: str, data: bytes, mime: str) -> dict:
    """Envia o arquivo para a pasta do álbum. Nome repetido dá erro (não sobrescreve)."""
    token, parent = _token(), folder_id(node)
    target = f"/me/drive/items/{parent}:/{graph.quote_path(name)}:"
    if len(data) <= SMALL_UPLOAD:
        return graph.call(token, "PUT", f"{target}/content?@microsoft.graph.conflictBehavior=fail",
                          raw=data, content_type=mime)
    session = graph.call(token, "POST", f"{target}/createUploadSession",
                         {"item": {"@microsoft.graph.conflictBehavior": "fail"}})
    url, item = session["uploadUrl"], {}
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


def move_file(photo: Photo, target: Node) -> None:
    graph.call(_token(), "PATCH", f"/me/drive/items/{photo.onedrive_item_id}",
               {"parentReference": {"id": folder_id(target)}, "@microsoft.graph.conflictBehavior": "fail"})


def trash_file(photo: Photo) -> None:
    """Vai para a lixeira do OneDrive (fica lá 30 dias)."""
    graph.call(_token(), "DELETE", f"/me/drive/items/{photo.onedrive_item_id}")


def restore_file(photo: Photo) -> None:
    graph.call(_token(), "POST", f"/me/drive/items/{photo.onedrive_item_id}/restore", {})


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
    item = graph.get_json(_token(), f"/me/drive/items/{photo.onedrive_item_id}?$select=id,@microsoft.graph.downloadUrl")
    return item["@microsoft.graph.downloadUrl"]


def thumbnail(photo: Photo, size: str) -> bytes | None:
    token = _token()
    base = f"/me/drive/items/{photo.onedrive_item_id}/thumbnails/0"
    return graph.get_bytes(token, f"{base}/{size}/content") or graph.get_bytes(token, f"{base}/large/content")
