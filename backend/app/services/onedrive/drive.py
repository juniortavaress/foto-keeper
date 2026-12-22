"""Muda o OneDrive de verdade: pastas, arquivos e álbuns. Cada ação do app chama isto antes de salvar no banco."""
import time

from flask import current_app

from app.core.errors import ApiError
from app.models import Folder, Photo
from app.services.onedrive import account, graph

SMALL_UPLOAD = 4 * 1024 * 1024  # acima disto o Graph pede envio em partes
CHUNK = 5 * 320 * 1024  # partes múltiplas de 320 KB, como o Graph exige
PROGRESS_CHUNK = 2 * 320 * 1024  # partes menores quando a tela acompanha o %


def _token() -> str:
    return account.token()


def _root_id() -> str:
    path = graph.quote_path(account.require_root())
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


def download_url(photo: Photo) -> str:
    # Sem $select: com ele o Graph às vezes não manda o link de download
    item = graph.get_json(_token(), f"/me/drive/items/{photo.onedrive_item_id}")
    if "@microsoft.graph.downloadUrl" not in item:
        raise ApiError("O OneDrive não deu o link deste arquivo. Tente de novo.", 502)
    return item["@microsoft.graph.downloadUrl"]


_thumb_links: dict[tuple[str, str], tuple[str, float]] = {}  # (item, tamanho) -> (link, quando venceu)
_THUMB_TTL = 50 * 60  # o link da Microsoft dura mais que isso; renova antes de vencer


def fetch_link(link: str) -> bytes:
    """Baixa um link pronto da Microsoft (miniatura), sem token."""
    status, body = graph.send("GET", link)
    if status >= 400:
        raise ApiError("O OneDrive não entregou a miniatura.", 502)
    return body


def thumbnail_links(photos: list[Photo], size: str) -> dict[int, str | None]:
    """Links das miniaturas de várias fotos: as que faltam vão ao Graph em pacotes de 20 ($batch)."""
    out, missing, now = {}, [], time.time()
    for p in photos:
        hit = _thumb_links.get((p.onedrive_item_id, size))
        if hit and hit[1] > now:
            out[p.id] = hit[0]
        else:
            missing.append(p)
    for i in range(0, len(missing), 20):
        chunk = {str(p.id): p for p in missing[i:i + 20]}
        reqs = [{"id": pid, "method": "GET", "url": f"/me/drive/items/{p.onedrive_item_id}/thumbnails?select={size}"}
                for pid, p in chunk.items()]
        for r in graph.call(_token(), "POST", "/$batch", {"requests": reqs}).get("responses", []):
            p = chunk.get(r.get("id"))
            if p is None:
                continue
            sets = ((r.get("body") or {}).get("value") or [{}]) if r.get("status", 500) < 400 else [{}]
            link = (sets[0].get(size) or {}).get("url")
            out[p.id] = link
            if link:
                _thumb_links[(p.onedrive_item_id, size)] = (link, now + _THUMB_TTL)
    return out


def thumbnail_link(photo: Photo, size: str) -> str | None:
    """Link pronto da miniatura na rede da Microsoft: o navegador baixa direto de lá, sem passar pelo servidor."""
    key, now = (photo.onedrive_item_id, size), time.time()
    hit = _thumb_links.get(key)
    if hit and hit[1] > now:
        return hit[0]
    data = graph.get_json(_token(), f"/me/drive/items/{photo.onedrive_item_id}/thumbnails?select={size}")
    sets = data.get("value") or [{}]
    link = (sets[0].get(size) or {}).get("url")
    if link:
        if len(_thumb_links) > 20000:
            _thumb_links.clear()
        _thumb_links[key] = (link, now + _THUMB_TTL)
    return link
