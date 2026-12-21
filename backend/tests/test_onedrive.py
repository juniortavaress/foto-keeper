"""Conexão com o OneDrive (login por código) e importação, com o OneDrive de mentira."""


def scenario(onedrive):
    """Fotos/2026/{12.06 - Peri, Galeria}; o álbum Comidas junta fotos das duas pastas."""
    year = onedrive.folder("2026")
    peri, gallery = onedrive.folder("12.06 - Peri", year), onedrive.folder("Galeria", year)
    a, b = onedrive.image("a.jpg", peri), onedrive.image("b.jpg", peri)
    onedrive.image("v.mp4", peri, mime="video/mp4")
    c = onedrive.image("c.jpg", gallery, size=2000)
    onedrive.bundle("2026-12 Peri", [a, b])
    onedrive.bundle("Comidas", [a, c])


def test_login_by_code_connects_with_write_access(anon_client, onedrive):
    onedrive.login_pending = 1
    assert anon_client.get("/api/onedrive/status").get_json()["connected"] is False
    assert anon_client.post("/api/onedrive/login").get_json()["userCode"] == "ABCD-1234"
    assert anon_client.post("/api/onedrive/login/poll").get_json() == {"state": "waiting"}
    assert anon_client.post("/api/onedrive/login/poll").get_json() == {"state": "connected"}
    status = anon_client.get("/api/onedrive/status").get_json()
    assert status["connected"] is True and status["owner"] == "Dono"


def test_import_needs_connection(anon_client):
    assert anon_client.post("/api/onedrive/import").status_code == 409


def test_import_mirrors_folders_and_albums(client, onedrive):
    scenario(onedrive)
    status = client.post("/api/onedrive/import").get_json()
    assert status["import"]["state"] == "done"
    assert "3 fotos" in status["import"]["message"] and "1 arquivos que não são foto" in status["import"]["message"]

    by_name = {n["name"]: n for n in client.get("/api/nodes").get_json()["children"]}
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


def test_imported_photo_thumbnail_comes_from_onedrive_and_is_kept(client, onedrive):
    scenario(onedrive)
    client.post("/api/onedrive/import")
    pid = client.get("/api/photos").get_json()[0]["id"]
    detail = client.get(f"/api/photos/{pid}").get_json()
    assert detail["camera"] == "samsung Galaxy S24" and detail["takenAt"].startswith("2026-12-06T10:30")
    assert client.get(f"/api/photos/{pid}/thumb").mimetype == "image/webp"
    asked = len(onedrive.calls)
    assert client.get(f"/api/photos/{pid}/thumb").status_code == 200
    assert len(onedrive.calls) == asked  # segunda vez sai do cache


def test_moving_an_imported_photo_uses_its_album(client, onedrive):
    scenario(onedrive)
    client.post("/api/onedrive/import")
    year = next(n for n in client.get("/api/nodes").get_json()["children"] if n["name"] == "2026")
    nodes = {n["name"]: n["id"] for n in client.get(f"/api/nodes/{year['id']}").get_json()["children"]}
    first = client.get(f"/api/nodes/{nodes['12.06 - Peri']}/photos").get_json()[0]
    name = client.get(f"/api/photos/{first['id']}").get_json()["filename"]
    assert client.post("/api/photos/move", json={"ids": [first["id"]], "nodeId": nodes["Galeria"]}).status_code == 200
    item = next(i for i in onedrive.items.values() if i["name"] == name)
    assert onedrive.path(item["parent"]) == "Fotos/2026/Galeria"
    # Saiu do álbum do Peri e entrou no da Galeria (criado agora); se estava em Comidas, continua.
    assert "2026-12 Peri" not in onedrive.album_names(item["id"])
    assert "Galeria" in onedrive.album_names(item["id"])


def test_disconnect_forgets_the_access(client):
    assert client.post("/api/onedrive/logout").status_code == 204
    assert client.get("/api/onedrive/status").get_json()["connected"] is False
