from app.core.extensions import db
from app.models import Photo
from app.services.onedrive import graph
from conftest import jpeg_bytes, make_folder, upload


def hashes(app):
    with app.app_context():
        return {p.filename: p.content_hash for p in db.session.query(Photo).all()}


def test_same_content_has_the_same_hash_even_with_another_name(client, app):
    trip = make_folder(client, "Viagem")
    upload(client, name="a.jpg")
    upload(client, trip, name="copia.jpg")
    upload(client, name="outra.jpg", data=jpeg_bytes(color=(0, 0, 200)))
    got = hashes(app)
    assert got["a.jpg"] and got["a.jpg"] == got["copia.jpg"] != got["outra.jpg"]


def test_import_saves_the_hash(client, app, onedrive):
    onedrive.image("IMG.jpg", "root")
    client.post("/api/onedrive/import")
    client.post("/api/onedrive/sync")
    assert hashes(app)["IMG.jpg"]


def test_hash_follows_the_content(client, app, onedrive):
    photo_id = upload(client, name="a.jpg").get_json()["photo"]["id"]
    before = hashes(app)["a.jpg"]
    client.post("/api/photos/date", json={"ids": [photo_id], "takenAt": "2020-01-02T03:04:00"})
    dated = hashes(app)["a.jpg"]
    assert dated and dated != before
    next(i for i in onedrive.items.values() if i["name"] == "a.jpg")["data"] = b"editada la"
    client.post("/api/onedrive/sync")
    assert hashes(app)["a.jpg"] not in (None, before, dated)


def test_sync_fills_the_hashes_that_are_missing(client, app, onedrive, monkeypatch):
    upload(client, name="a.jpg")
    client.post("/api/onedrive/sync")
    with app.app_context():
        db.session.query(Photo).update({"content_hash": None})
        db.session.commit()
    # Nada mudou no OneDrive: o delta vem vazio, como na vida real
    monkeypatch.setattr(onedrive, "_inside", lambda item, root: False)
    client.post("/api/onedrive/sync")
    assert hashes(app)["a.jpg"]


def test_sync_survives_a_failure_when_filling_hashes(client, app, onedrive, monkeypatch):
    onedrive.image("IMG.jpg", "root")
    for item in onedrive.items.values():
        item["no_hash"] = True
    send = onedrive.send
    monkeypatch.setattr(graph, "send", lambda method, url, *a: (500, b"{}") if url.endswith("$batch") else send(method, url, *a))
    assert client.post("/api/onedrive/sync").status_code == 200
    assert hashes(app) == {"IMG.jpg": None}
