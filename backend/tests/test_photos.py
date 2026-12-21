"""Fotos: enviar, mover entre pastas, álbuns, favoritas, lixeira e o cache das imagens."""
import io
import os

from conftest import jpeg_bytes, make_folder, make_node, upload


def item_of(onedrive, name):
    return next(i for i in onedrive.items.values() if i["name"] == name and not i.get("deleted"))


def test_upload_goes_to_the_folder_and_optionally_to_an_album(client, onedrive):
    gallery = make_folder(client, "Galeria")
    album = make_node(client, "Peri", "album")
    r = upload(client, gallery, album_id=album)
    assert r.status_code == 201
    photo = r.get_json()["photo"]
    assert photo["takenAt"].startswith("2026-12-06T10:30") and photo["w"] == 1200
    item = item_of(onedrive, "IMG_001.jpg")
    assert onedrive.path(item["parent"]) == "Fotos/Galeria" and onedrive.album_names(item["id"]) == ["Peri"]
    info = client.get(f"/api/photos/{photo['id']}").get_json()
    assert info["camera"] == "samsung Galaxy S24" and info["folder"]["path"] == "Fotos/Galeria"
    assert [a["name"] for a in info["albums"]] == ["Peri"] and info["inOneDrive"] is True
    thumb = client.get(f"/api/photos/{photo['id']}/thumb")
    assert thumb.status_code == 200 and thumb.mimetype == "image/webp"
    original = client.get(f"/api/photos/{photo['id']}/original")
    assert original.status_code == 302 and original.location == f"https://download.example/{item['id']}"


def test_upload_without_folder_goes_to_the_main_folder(client, onedrive):
    assert upload(client).status_code == 201
    assert onedrive.path(item_of(onedrive, "IMG_001.jpg")["parent"]) == "Fotos"


def test_big_upload_goes_in_parts(client, onedrive):
    big = jpeg_bytes(size=(3000, 3000)) + b"\0" * (5 * 1024 * 1024)
    assert upload(client, name="big.jpg", data=big).status_code == 201
    assert item_of(onedrive, "big.jpg")["size"] == len(big)


def test_upload_skips_same_name_and_size(client):
    gallery = make_folder(client, "Galeria")
    assert upload(client, gallery).status_code == 201
    r = upload(client, gallery)
    assert r.status_code == 200 and r.get_json()["skipped"] is True


def test_upload_rejects_non_photos(client):
    r = client.post("/api/photos/upload", data={"file": (io.BytesIO(b"oi"), "nota.txt")},
                    content_type="multipart/form-data")
    assert r.status_code == 415


def test_move_changes_only_the_folder(client, onedrive):
    a, b = make_folder(client, "A"), make_folder(client, "B")
    album = make_node(client, "Peri", "album")
    pid = upload(client, a, album_id=album).get_json()["photo"]["id"]
    assert client.post("/api/photos/move", json={"ids": [pid], "folderId": b}).get_json() == {"changed": 1}
    item = item_of(onedrive, "IMG_001.jpg")
    assert onedrive.path(item["parent"]) == "Fotos/B" and onedrive.album_names(item["id"]) == ["Peri"]
    assert client.get(f"/api/folders/{a}").get_json()["photos"] == []
    assert client.post("/api/photos/move", json={"ids": [pid], "folderId": None}).get_json() == {"changed": 1}
    assert onedrive.path(item_of(onedrive, "IMG_001.jpg")["parent"]) == "Fotos"


def test_move_refuses_a_name_that_already_exists_there(client):
    a, b = make_folder(client, "A"), make_folder(client, "B")
    upload(client, b)
    pid = upload(client, a).get_json()["photo"]["id"]
    assert client.post("/api/photos/move", json={"ids": [pid], "folderId": b}).status_code == 409


def test_add_and_remove_from_albums(client, onedrive):
    pid = upload(client).get_json()["photo"]["id"]
    food = make_node(client, "Comidas", "album")
    year = make_node(client, "2026", "collection")
    assert client.post("/api/photos/add", json={"ids": [pid], "nodeId": year}).status_code == 422
    assert client.post("/api/photos/add", json={"ids": [pid], "nodeId": food}).get_json() == {"changed": 1}
    assert client.post("/api/photos/add", json={"ids": [pid], "nodeId": food}).get_json() == {"changed": 0}
    item = item_of(onedrive, "IMG_001.jpg")
    assert onedrive.album_names(item["id"]) == ["Comidas"] and onedrive.path(item["parent"]) == "Fotos"
    assert client.get("/api/photos?view=loose").get_json() == []
    assert client.post("/api/photos/remove", json={"ids": [pid], "nodeId": food}).get_json() == {"changed": 1}
    assert onedrive.album_names(item["id"]) == []
    assert [p["id"] for p in client.get("/api/photos?view=loose").get_json()] == [pid]  # volta a "Sem álbum"


def test_favorites_stay_in_the_app(client):
    a = upload(client, name="A.jpg").get_json()["photo"]["id"]
    upload(client, name="B.jpg", data=jpeg_bytes(color=(0, 0, 200)))
    client.post("/api/photos/favorite", json={"ids": [a], "value": True})
    favs = client.get("/api/photos?view=favorites").get_json()
    assert [p["id"] for p in favs] == [a] and favs[0]["favorite"] is True


def test_trash_uses_the_onedrive_recycle_bin(client, onedrive, app):
    pid = upload(client).get_json()["photo"]["id"]
    item_id = item_of(onedrive, "IMG_001.jpg")["id"]
    client.post("/api/photos/trash", json={"ids": [pid]})
    assert onedrive.items[item_id].get("deleted") is True
    assert client.get("/api/photos?view=all").get_json() == []
    assert [p["id"] for p in client.get("/api/photos?view=trash").get_json()] == [pid]
    client.post("/api/photos/restore", json={"ids": [pid]})
    assert not onedrive.items[item_id].get("deleted")
    client.post("/api/photos/trash", json={"ids": [pid]})
    assert client.post("/api/trash/empty", json={}).get_json() == {"changed": 1}
    assert client.get(f"/api/photos/{pid}").status_code == 404
    assert os.listdir(app.config["PHOTO_DIR"]) == []


def test_actions_validate_ids(client):
    assert client.post("/api/photos/favorite", json={"ids": []}).status_code == 422
    assert client.post("/api/photos/trash", json={"ids": [999]}).status_code == 404


def test_cache_drops_old_screen_versions_and_keeps_under_the_limit(tmp_path):
    from app.core.storage import PhotoCache
    cache = PhotoCache(str(tmp_path), max_bytes=250, large_max_age=60)
    cache.save("a-t.webp", b"x" * 100)
    cache.save("b-t.webp", b"x" * 100)
    cache.save("old-l.webp", b"x" * 10)
    os.utime(tmp_path / "old-l.webp", (0, 0))
    os.utime(tmp_path / "a-t.webp", (1000, 1000))
    cache.save("c-t.webp", b"x" * 100)
    cache.prune()
    assert sorted(os.listdir(tmp_path)) == ["b-t.webp", "c-t.webp"]


def test_folder_upload_creates_the_subfolders(client, onedrive):
    gallery = make_folder(client, "Galeria")
    for name in ("a.jpg", "b.jpg"):
        form = {"file": (io.BytesIO(jpeg_bytes()), name), "folderId": str(gallery), "subPath": "Viagem/Dia 1"}
        assert client.post("/api/photos/upload", data=form, content_type="multipart/form-data").status_code == 201
    assert onedrive.path(item_of(onedrive, "b.jpg")["parent"]) == "Fotos/Galeria/Viagem/Dia 1"
    tree = client.get("/api/folders/tree").get_json()
    assert tree[0]["children"][0]["children"][0]["name"] == "Dia 1"


def test_upload_reports_onedrive_progress(client, onedrive):
    big = jpeg_bytes() + os.urandom(1500 * 1024)  # algumas partes de 640 KB
    form = {"file": (io.BytesIO(big), "grande.jpg"), "uploadId": "abc123"}
    assert client.post("/api/photos/upload", data=form, content_type="multipart/form-data").status_code == 201
    assert client.get("/api/photos/upload/abc123").get_json() == {"pct": 100}
    assert client.get("/api/photos/upload/outro").get_json() == {"pct": 0}


def test_trash_shows_days_left_until_onedrive_deletes(client, onedrive):
    photo = upload(client).get_json()["photo"]
    client.post("/api/photos/trash", json={"ids": [photo["id"]]})
    assert client.get("/api/photos?view=trash").get_json()[0]["daysLeft"] == 30


def test_set_date_writes_exif_on_jpeg_and_keeps_it_on_import(client, onedrive):
    photo = upload(client).get_json()["photo"]
    assert client.post("/api/photos/date", json={"ids": [photo["id"]], "takenAt": "2008-05-10T14:00"}).get_json() == {"changed": 1}
    assert client.get(f"/api/photos/{photo['id']}").get_json()["takenAt"].startswith("2008-05-10T14:00")
    sent = next(i["data"] for i in onedrive.items.values() if i.get("data"))
    assert b"2008:05:10 14:00:00" in sent  # a data foi gravada dentro do arquivo


def test_set_date_rejects_nonsense(client, onedrive):
    photo = upload(client).get_json()["photo"]
    assert client.post("/api/photos/date", json={"ids": [photo["id"]], "takenAt": "ontem"}).status_code == 400
