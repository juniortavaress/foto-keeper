"""OneDrive com a Microsoft fingida: login por código, importação e miniaturas."""
import io
import json

import pytest
from PIL import Image

from app.services.onedrive import graph

ROOT = {"id": "root"}


def image_item(item_id, name, size=1000, taken="2026-12-06T10:30:00Z"):
    return {"id": item_id, "name": name, "size": size, "file": {"mimeType": "image/jpeg"},
            "image": {"width": 4000, "height": 3000},
            "photo": {"takenDateTime": taken, "cameraMake": "samsung", "cameraModel": "Galaxy S24"}}


def folder(item_id, name):
    return {"id": item_id, "name": name, "folder": {"childCount": 1}}


# Fotos/2026/{Peri, Galeria}; Comidas junta fotos de duas pastas.
GRAPH = {
    "/me/drive/root:/Pessoal/Fotos": ROOT,
    "/me/drive/items/root/children": [folder("y26", "2026")],
    "/me/drive/items/y26/children": [folder("peri", "12.06 - Peri"), folder("gal", "Galeria")],
    "/me/drive/items/peri/children": [image_item("p1", "a.jpg"), image_item("p2", "b.jpg"),
                                      {"id": "v1", "name": "v.mp4", "size": 5, "file": {"mimeType": "video/mp4"}}],
    "/me/drive/items/gal/children": [image_item("g1", "c.jpg", 2000)],
    "/me/drive/bundles": [{"id": "bPeri", "name": "2026-12 Peri"}, {"id": "bFood", "name": "Comidas"}],
    "/me/drive/items/bPeri/children": [{"name": "a.jpg", "size": 1000}, {"name": "b.jpg", "size": 1000}],
    "/me/drive/items/bFood/children": [{"name": "a.jpg", "size": 1000}, {"name": "c.jpg", "size": 2000}],
}


@pytest.fixture
def microsoft(monkeypatch):
    """Troca as chamadas HTTP por respostas prontas. `calls` guarda o que foi pedido."""
    state = {"pending": 1, "calls": []}

    def send(method, url, form=None, token=None):
        state["calls"].append((method, url, form))
        if url.endswith("/devicecode"):
            return 200, json.dumps({"device_code": "dev", "user_code": "ABCD-1234",
                                    "verification_uri": "https://www.microsoft.com/link", "expires_in": 900}).encode()
        if url.endswith("/token"):
            if form.get("grant_type", "").endswith("device_code") and state["pending"]:
                state["pending"] -= 1
                return 400, b'{"error": "authorization_pending"}'
            return 200, b'{"access_token": "at", "refresh_token": "rt", "expires_in": 3600}'
        path = url.replace(graph.API, "").split("?")[0]
        if path == "/me/drive":
            return 200, b'{"owner": {"user": {"displayName": "Dono"}}}'
        if "/thumbnails/" in path:
            buf = io.BytesIO()
            Image.new("RGB", (800, 600), (10, 120, 60)).save(buf, "JPEG")
            return 200, buf.getvalue()
        if path.startswith("/me/drive/items/") and "children" not in path:
            return 200, b'{"@microsoft.graph.downloadUrl": "https://download.example/a.jpg"}'
        value = GRAPH[path]
        return 200, json.dumps(value if isinstance(value, dict) else {"value": value}).encode()

    monkeypatch.setattr(graph, "send", send)
    return state


def connect(client):
    code = client.post("/api/onedrive/login").get_json()
    assert code["userCode"] == "ABCD-1234"
    assert client.post("/api/onedrive/login/poll").get_json() == {"state": "waiting"}
    assert client.post("/api/onedrive/login/poll").get_json() == {"state": "connected"}


def test_login_by_code_asks_read_only_and_connects(client, microsoft):
    assert client.get("/api/onedrive/status").get_json()["connected"] is False
    connect(client)
    status = client.get("/api/onedrive/status").get_json()
    assert status["connected"] is True and status["owner"] == "Dono"
    assert microsoft["calls"][0][2]["scope"] == "Files.Read offline_access"


def test_import_needs_connection(client, microsoft):
    assert client.post("/api/onedrive/import").status_code == 409


def test_import_mirrors_folders_and_albums(client, microsoft):
    connect(client)
    status = client.post("/api/onedrive/import").get_json()
    assert status["import"]["state"] == "done"
    assert "3 fotos" in status["import"]["message"] and "1 arquivos que não são foto" in status["import"]["message"]

    top = client.get("/api/nodes").get_json()["children"]
    by_name = {n["name"]: n for n in top}
    assert by_name["2026"]["kind"] == "collection"
    assert by_name["Comidas"]["kind"] == "virtual"  # fotos de pastas diferentes
    year = client.get(f"/api/nodes/{by_name['2026']['id']}").get_json()["children"]
    peri = next(n for n in year if n["name"] == "12.06 - Peri")
    assert peri["kind"] == "album"
    assert len(client.get(f"/api/nodes/{peri['id']}/photos").get_json()) == 2
    assert len(client.get(f"/api/nodes/{by_name['Comidas']['id']}/photos").get_json()) == 2

    # Rodar de novo não duplica nada.
    client.post("/api/onedrive/import")
    assert len(client.get("/api/photos").get_json()) == 3
    assert len(client.get("/api/nodes").get_json()["children"]) == 2


def test_imported_photo_thumbnail_comes_from_onedrive_and_is_kept(client, microsoft):
    connect(client)
    client.post("/api/onedrive/import")
    pid = client.get("/api/photos").get_json()[0]["id"]
    detail = client.get(f"/api/photos/{pid}").get_json()
    assert detail["camera"] == "samsung Galaxy S24" and detail["takenAt"].startswith("2026-12-06T10:30")
    first = client.get(f"/api/photos/{pid}/thumb")
    assert first.status_code == 200 and first.mimetype == "image/webp"
    asked = len(microsoft["calls"])
    assert client.get(f"/api/photos/{pid}/thumb").status_code == 200
    assert len(microsoft["calls"]) == asked  # segunda vez sai do que ficou guardado
    original = client.get(f"/api/photos/{pid}/original")
    assert original.status_code == 302 and original.location == "https://download.example/a.jpg"


def test_disconnect_forgets_the_access(client, microsoft):
    connect(client)
    assert client.post("/api/onedrive/logout").status_code == 204
    assert client.get("/api/onedrive/status").get_json()["connected"] is False
