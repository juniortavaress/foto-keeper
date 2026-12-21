import io
import os

from conftest import jpeg_bytes, make_node, upload


def setup_albums(client):
    year = make_node(client, "2026", "collection")
    gallery = make_node(client, "Galeria", "album", year)
    peri = make_node(client, "Peri", "album", year)
    food = make_node(client, "Comidas", "virtual")
    return gallery, peri, food


def item_of(onedrive, name):
    return next(i for i in onedrive.items.values() if i["name"] == name and not i.get("deleted"))


def test_upload_goes_to_the_onedrive_folder_and_album(client, onedrive):
    gallery, _, _ = setup_albums(client)
    r = upload(client, gallery)
    assert r.status_code == 201
    photo = r.get_json()["photo"]
    assert photo["takenAt"].startswith("2026-12-06T10:30") and photo["w"] == 1200
    item = item_of(onedrive, "IMG_001.jpg")
    assert onedrive.path(item["parent"]) == "Fotos/2026/Galeria"
    assert onedrive.album_names(item["id"]) == ["Galeria"]  # o álbum nasce com a primeira foto
    info = client.get(f"/api/photos/{photo['id']}").get_json()
    assert info["camera"] == "samsung Galaxy S24" and [a["name"] for a in info["albums"]] == ["Galeria"]
    thumb = client.get(f"/api/photos/{photo['id']}/thumb")
    assert thumb.status_code == 200 and thumb.mimetype == "image/webp"
    original = client.get(f"/api/photos/{photo['id']}/original")
    assert original.status_code == 302 and original.location == f"https://download.example/{item['id']}"


def test_big_upload_goes_in_parts(client, onedrive):
    gallery, _, _ = setup_albums(client)
    big = jpeg_bytes(size=(3000, 3000)) + b"\0" * (5 * 1024 * 1024)
    assert upload(client, gallery, "big.jpg", big).status_code == 201
    assert item_of(onedrive, "big.jpg")["size"] == len(big)


def test_upload_skips_same_name_and_size(client):
    gallery, _, _ = setup_albums(client)
    assert upload(client, gallery).status_code == 201
    r = upload(client, gallery)
    assert r.status_code == 200 and r.get_json()["skipped"] is True
    assert len(client.get(f"/api/nodes/{gallery}/photos").get_json()) == 1


def test_upload_needs_onedrive(anon_client):
    year = anon_client.post("/api/nodes", json={"name": "2026", "kind": "collection"})
    assert year.status_code == 409 and "Conecte" in year.get_json()["error"]


def test_upload_only_into_albums_with_folder(client):
    _, _, food = setup_albums(client)
    assert upload(client, food).status_code == 422


def test_upload_rejects_non_photos(client):
    gallery, _, _ = setup_albums(client)
    r = client.post(f"/api/nodes/{gallery}/photos", data={"file": (io.BytesIO(b"oi"), "nota.txt")},
                    content_type="multipart/form-data")
    assert r.status_code == 415


def test_move_changes_folder_and_album(client, onedrive):
    gallery, peri, _ = setup_albums(client)
    pid = upload(client, gallery).get_json()["photo"]["id"]
    assert client.post("/api/photos/move", json={"ids": [pid], "nodeId": peri}).get_json() == {"changed": 1}
    info = client.get(f"/api/photos/{pid}").get_json()
    assert info["home"]["name"] == "Peri" and [a["name"] for a in info["albums"]] == ["Peri"]
    assert client.get(f"/api/nodes/{gallery}/photos").get_json() == []
    item = item_of(onedrive, "IMG_001.jpg")
    assert onedrive.path(item["parent"]) == "Fotos/2026/Peri" and onedrive.album_names(item["id"]) == ["Peri"]


def test_cannot_move_into_photo_only_album(client):
    gallery, _, food = setup_albums(client)
    pid = upload(client, gallery).get_json()["photo"]["id"]
    r = client.post("/api/photos/move", json={"ids": [pid], "nodeId": food})
    assert r.status_code == 422 and "Adicionar" in r.get_json()["error"]


def test_move_refuses_a_file_that_already_exists_there(client):
    gallery, peri, _ = setup_albums(client)
    upload(client, peri)
    pid = upload(client, gallery).get_json()["photo"]["id"]
    assert client.post("/api/photos/move", json={"ids": [pid], "nodeId": peri}).status_code == 409


def test_add_keeps_the_file_where_it_is(client, onedrive):
    gallery, _, food = setup_albums(client)
    pid = upload(client, gallery).get_json()["photo"]["id"]
    assert client.post("/api/photos/add", json={"ids": [pid], "nodeId": food}).get_json() == {"changed": 1}
    assert client.post("/api/photos/add", json={"ids": [pid], "nodeId": food}).get_json() == {"changed": 0}
    info = client.get(f"/api/photos/{pid}").get_json()
    assert info["home"]["name"] == "Galeria"
    assert sorted(a["name"] for a in info["albums"]) == ["Comidas", "Galeria"]
    item = item_of(onedrive, "IMG_001.jpg")
    assert onedrive.path(item["parent"]) == "Fotos/2026/Galeria"
    assert onedrive.album_names(item["id"]) == ["Comidas", "Galeria"]
    root = client.get("/api/nodes").get_json()["children"]
    assert next(c for c in root if c["name"] == "Comidas")["photos"] == 1


def test_remove_from_album_but_not_from_its_own_folder(client, onedrive):
    gallery, _, food = setup_albums(client)
    pid = upload(client, gallery).get_json()["photo"]["id"]
    client.post("/api/photos/add", json={"ids": [pid], "nodeId": food})
    assert client.post("/api/photos/remove", json={"ids": [pid], "nodeId": gallery}).status_code == 422
    assert client.post("/api/photos/remove", json={"ids": [pid], "nodeId": food}).get_json() == {"changed": 1}
    assert onedrive.album_names(item_of(onedrive, "IMG_001.jpg")["id"]) == ["Galeria"]


def test_favorites_stay_in_the_app(client):
    gallery, _, _ = setup_albums(client)
    a = upload(client, gallery, "A.jpg").get_json()["photo"]["id"]
    upload(client, gallery, "B.jpg", jpeg_bytes(color=(0, 0, 200)))
    client.post("/api/photos/favorite", json={"ids": [a], "value": True})
    favs = client.get("/api/photos?view=favorites").get_json()
    assert [p["id"] for p in favs] == [a] and favs[0]["favorite"] is True


def test_loose_photos_are_the_ones_in_no_album(client):
    gallery, _, _ = setup_albums(client)
    pid = upload(client, gallery).get_json()["photo"]["id"]
    assert client.get("/api/photos?view=loose").get_json() == []
    assert client.get("/api/photos?view=bogus").status_code == 404
    assert client.get("/api/photos?view=all").get_json()[0]["id"] == pid


def test_trash_uses_the_onedrive_recycle_bin(client, onedrive, app):
    gallery, _, _ = setup_albums(client)
    pid = upload(client, gallery).get_json()["photo"]["id"]
    item_id = item_of(onedrive, "IMG_001.jpg")["id"]
    client.post("/api/photos/trash", json={"ids": [pid]})
    assert onedrive.items[item_id].get("deleted") is True
    assert client.get("/api/photos?view=all").get_json() == []
    assert [p["id"] for p in client.get("/api/photos?view=trash").get_json()] == [pid]
    client.post("/api/photos/restore", json={"ids": [pid]})
    assert not onedrive.items[item_id].get("deleted")
    assert len(client.get("/api/photos?view=all").get_json()) == 1

    client.post("/api/photos/trash", json={"ids": [pid]})
    assert client.post("/api/trash/empty", json={}).get_json() == {"changed": 1}
    assert client.get(f"/api/photos/{pid}").status_code == 404
    assert os.listdir(app.config["PHOTO_DIR"]) == []  # o cache dela foi junto


def test_actions_validate_ids(client):
    assert client.post("/api/photos/favorite", json={"ids": []}).status_code == 422
    assert client.post("/api/photos/trash", json={"ids": [999]}).status_code == 404


def test_cache_drops_old_screen_versions_and_keeps_under_the_limit(tmp_path):
    from app.core.storage import PhotoCache
    cache = PhotoCache(str(tmp_path), max_bytes=250, large_max_age=60)
    cache.save("a-t.webp", b"x" * 100)
    cache.save("b-t.webp", b"x" * 100)
    cache.save("old-l.webp", b"x" * 10)
    os.utime(tmp_path / "old-l.webp", (0, 0))  # versão de tela sem uso há muito tempo
    os.utime(tmp_path / "a-t.webp", (1000, 1000))  # a usada há mais tempo
    cache.save("c-t.webp", b"x" * 100)
    cache.prune()
    assert sorted(os.listdir(tmp_path)) == ["b-t.webp", "c-t.webp"]
