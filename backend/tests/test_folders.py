"""Pastas: espelho exato do OneDrive."""
from conftest import make_folder, upload


def test_folders_mirror_onedrive(client, onedrive):
    year = make_folder(client, "2026")
    gallery = make_folder(client, "Galeria", year)
    make_folder(client, "2025")
    assert onedrive.path(next(i["id"] for i in onedrive.items.values() if i["name"] == "Galeria")) == "Fotos/2026/Galeria"
    upload(client, gallery)

    root = client.get("/api/folders").get_json()
    assert [f["name"] for f in root["folders"]] == ["2026", "2025"] and root["fullPath"] == "Fotos"
    inside = client.get(f"/api/folders/{gallery}").get_json()
    assert inside["fullPath"] == "Fotos/2026/Galeria" and len(inside["photos"]) == 1
    assert [p["name"] for p in inside["path"]] == ["2026", "Galeria"]
    assert client.get("/api/folders/tree").get_json()[0]["children"][0]["name"] == "Galeria"


def test_rename_move_and_delete_change_onedrive(client, onedrive):
    a = make_folder(client, "2026")
    b = make_folder(client, "Viagens")
    assert client.patch(f"/api/folders/{b}", json={"parentId": a, "name": "Passeios"}).status_code == 200
    item = next(i for i in onedrive.items.values() if i["name"] == "Passeios")
    assert onedrive.path(item["id"]) == "Fotos/2026/Passeios"
    assert client.patch(f"/api/folders/{a}", json={"parentId": b}).status_code == 422
    assert client.post("/api/folders", json={"name": "passeios", "parentId": a}).status_code == 409

    upload(client, b)
    assert client.delete(f"/api/folders/{b}").status_code == 409  # tem foto, sem confirmar
    assert client.delete(f"/api/folders/{a}").status_code == 409  # tem subpasta
    empty = make_folder(client, "Vazia")
    assert client.delete(f"/api/folders/{empty}").status_code == 204
    assert not any(i["name"] == "Vazia" and not i.get("deleted") for i in onedrive.items.values())


def test_folders_need_onedrive(anon_client):
    r = anon_client.post("/api/folders", json={"name": "2026"})
    assert r.status_code == 409 and "Conecte" in r.get_json()["error"]


def test_deleted_folder_is_recreated_when_photo_is_restored(client, onedrive):
    year = make_folder(client, "2026")
    trip = make_folder(client, "Viagem", year)
    photo = upload(client, trip).get_json()["photo"]
    client.post("/api/photos/trash", json={"ids": [photo["id"]]})
    assert client.delete(f"/api/folders/{trip}").status_code == 204
    client.post("/api/photos/restore", json={"ids": [photo["id"]]})
    assert client.get(f"/api/photos/{photo['id']}").get_json()["folder"]["path"] == "Fotos/2026/Viagem"
    item = next(i for i in onedrive.items.values() if i.get("size") and not i.get("folder"))
    assert onedrive.path(item["parent"]) == "Fotos/2026/Viagem"


def test_folder_with_photos_and_subfolders_goes_to_the_trash(client, onedrive):
    trip = make_folder(client, "Viagem")
    day = make_folder(client, "Dia 1", trip)
    upload(client, trip, name="a.jpg")
    photo = upload(client, day, name="b.jpg").get_json()["photo"]
    assert client.get(f"/api/folders/{trip}").get_json()["folder"]["contents"] == {"photos": 2, "folders": 1}
    assert client.delete(f"/api/folders/{trip}?withPhotos=1&opId=del1").status_code == 204
    assert client.get("/api/folders/progress/del1").get_json() == {"pct": 100, "step": "pronto"}
    assert client.get("/api/folders").get_json()["folders"] == []
    assert all(i.get("deleted") for i in onedrive.items.values() if i["name"] in ("a.jpg", "b.jpg"))
    client.post("/api/photos/restore", json={"ids": [photo["id"]]})
    item = next(i for i in onedrive.items.values() if i["name"] == "b.jpg")
    assert onedrive.path(item["parent"]) == "Fotos/Viagem/Dia 1"


def test_reorder_keeps_the_order_chosen_in_the_app(client, onedrive):
    ids = [client.post("/api/folders", json={"name": n}).get_json()["id"] for n in ("A", "B", "C")]
    names = lambda: [f["name"] for f in client.get("/api/folders").get_json()["folders"]]  # noqa: E731
    assert names() == ["A", "B", "C"]
    assert client.post("/api/folders/reorder", json={"parentId": None, "ids": [ids[2], ids[0], ids[1]]}).status_code == 200
    assert names() == ["C", "A", "B"]
    assert client.post("/api/folders/reorder", json={"parentId": None, "ids": [ids[0]]}).status_code == 400
