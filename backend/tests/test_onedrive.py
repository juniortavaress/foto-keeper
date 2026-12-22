"""Conexão com o OneDrive (login por código) e importação, com o OneDrive de mentira."""


def scenario(onedrive):
    """Fotos/2026/{12.06 - Peri, Galeria} e uma foto solta na raiz."""
    year = onedrive.folder("2026")
    peri, gallery = onedrive.folder("12.06 - Peri", year), onedrive.folder("Galeria", year)
    onedrive.image("a.jpg", peri), onedrive.image("b.jpg", peri)
    onedrive.image("v.mp4", peri, mime="video/mp4")
    onedrive.image("h.heif", peri, mime="application/octet-stream")  # HEIF que o OneDrive não reconhece
    onedrive.image("notas.txt", peri, mime="text/plain")  # não é foto nem vídeo: fica de fora
    onedrive.image("c.jpg", gallery, size=2000)
    onedrive.image("solta.jpg", "root", size=3000)


def test_login_by_code_connects(anon_client, onedrive):
    onedrive.login_pending = 1
    assert anon_client.get("/api/onedrive/status").get_json()["connected"] is False
    assert anon_client.post("/api/onedrive/login").get_json()["userCode"] == "ABCD-1234"
    assert anon_client.post("/api/onedrive/login/poll").get_json() == {"state": "waiting"}
    assert anon_client.post("/api/onedrive/login/poll").get_json() == {"state": "connected"}
    status = anon_client.get("/api/onedrive/status").get_json()
    assert status["connected"] is True and status["owner"] == "Dono"


def test_import_needs_connection(anon_client):
    assert anon_client.post("/api/onedrive/import").status_code == 409


def test_import_mirrors_folders_and_leaves_albums_alone(client, onedrive):
    scenario(onedrive)
    status = client.post("/api/onedrive/import").get_json()
    assert status["import"]["state"] == "done"
    assert status["import"]["message"].startswith("5 fotos, 1 vídeo, 3 pastas. 1 arquivos que não são foto nem vídeo")

    root = client.get("/api/folders").get_json()
    assert [f["name"] for f in root["folders"]] == ["2026"] and len(root["photos"]) == 1
    year = client.get(f"/api/folders/{root['folders'][0]['id']}").get_json()
    assert sorted(f["name"] for f in year["folders"]) == ["12.06 - Peri", "Galeria"]

    albums = client.get("/api/nodes").get_json()
    assert albums["children"] == [] and albums["loose"]["photos"] == 6  # álbuns do OneDrive não entram
    assert onedrive.album_calls() == []

    client.post("/api/onedrive/import")  # de novo: não duplica
    assert len(client.get("/api/photos").get_json()) == 6
    assert client.get("/api/nodes").get_json()["children"] == []


def test_imported_photo_thumbnail_passes_through_the_backend(client, onedrive):
    scenario(onedrive)
    client.post("/api/onedrive/import")
    pid = client.get("/api/photos").get_json()[0]["id"]
    r = client.get(f"/api/photos/{pid}/thumb")
    assert r.status_code == 200 and r.mimetype == "image/jpeg" and r.data == onedrive.thumb
    asked = sum("/thumbnails" in u for _, u in onedrive.calls)
    assert client.get(f"/api/photos/{pid}/thumb").status_code == 200
    assert sum("/thumbnails" in u for _, u in onedrive.calls) == asked  # o link fica guardado: não pergunta de novo


def test_many_thumbnails_in_one_request(client, onedrive):
    scenario(onedrive)
    client.post("/api/onedrive/import")
    ids = [p["id"] for p in client.get("/api/photos").get_json()]
    r = client.post("/api/photos/thumbs", json={"ids": ids}, headers={"X-Requested-With": "photo-keeper"})
    assert r.status_code == 200 and set(r.get_json()) == {str(i) for i in ids}
    assert sum(u.endswith("/$batch") for _, u in onedrive.calls) == 1  # um pacote só para os links
    bad = client.post("/api/photos/thumbs", json={"ids": list(range(101))}, headers={"X-Requested-With": "photo-keeper"})
    assert bad.status_code == 400


def test_imported_photo_large_goes_straight_to_onedrive(client, onedrive):
    scenario(onedrive)
    client.post("/api/onedrive/import")
    pid = client.get("/api/photos").get_json()[0]["id"]
    r = client.get(f"/api/photos/{pid}/large")
    assert r.status_code == 302 and r.location.endswith("/c2048x2048")
    r = client.get(f"/api/photos/{pid}/large?inline=1")  # para guardar a favorita no aparelho
    assert r.status_code == 200 and r.data == onedrive.thumb


def test_disconnect_forgets_the_access(client):
    assert client.post("/api/onedrive/logout").status_code == 204
    assert client.get("/api/onedrive/status").get_json()["connected"] is False


def test_sync_brings_changes_made_directly_in_onedrive(client, onedrive):
    year = onedrive.folder("2026")
    trip = onedrive.folder("Viagem", year)
    a = onedrive.image("a.jpg", trip)
    b = onedrive.image("b.jpg", year)
    assert client.post("/api/onedrive/sync").get_json()["changed"] >= 4  # primeira vez: lê tudo
    tree = client.get("/api/folders/tree").get_json()
    assert tree[0]["name"] == "2026" and tree[0]["children"][0]["name"] == "Viagem"
    assert client.post("/api/onedrive/sync").get_json() == {"changed": 0}  # nada mudou

    # Lá: Viagem sai de 2026 e muda de nome, b.jpg é apagada, chega c.jpg
    onedrive.items[trip].update(parent="root", name="Viagem 2026")
    onedrive.items[b]["deleted"] = True
    onedrive.image("c.jpg", trip)
    assert client.post("/api/onedrive/sync").get_json()["changed"] == 3
    root = client.get("/api/folders").get_json()
    assert sorted(f["name"] for f in root["folders"]) == ["2026", "Viagem 2026"]
    inside = client.get(f"/api/folders/{next(f['id'] for f in root['folders'] if f['name'] == 'Viagem 2026')}").get_json()
    assert len(inside["photos"]) == 2  # a.jpg e c.jpg
    assert len(client.get("/api/photos?view=trash").get_json()) == 1  # b.jpg

    # Lá: a pasta 2026 é apagada; a foto restaurada volta da lixeira
    onedrive.items[year]["deleted"] = True
    onedrive.items[b]["deleted"] = False
    onedrive.items[b]["parent"] = trip
    client.post("/api/onedrive/sync")
    assert [f["name"] for f in client.get("/api/folders").get_json()["folders"]] == ["Viagem 2026"]
    assert client.get("/api/photos?view=trash").get_json() == []
    assert onedrive.alive(a)


def test_change_root_keeps_photos_inside_and_drops_the_rest(client, onedrive):
    scenario(onedrive)
    client.post("/api/onedrive/import")
    names = [f["name"] for f in client.get("/api/onedrive/folders?path=Pessoal/Fotos").get_json()]
    assert names == ["2026"]
    names_by_id = lambda: {p["id"]: client.get(f"/api/photos/{p['id']}").get_json()["filename"]  # noqa: E731
                           for p in client.get("/api/photos").get_json()}
    kept = next(i for i, n in names_by_id().items() if n == "a.jpg")
    client.post("/api/photos/favorite", json={"ids": [kept]})

    status = client.post("/api/onedrive/root", json={"path": "Pessoal/Fotos/2026"}).get_json()
    assert status["root"] == "Pessoal/Fotos/2026" and status["import"]["state"] == "done"
    assert sorted(names_by_id().values()) == ["a.jpg", "b.jpg", "c.jpg", "h.heif", "v.mp4"]  # solta.jpg ficou fora
    assert client.get(f"/api/photos/{kept}").get_json()["favorite"] is True
    assert sorted(f["name"] for f in client.get("/api/folders").get_json()["folders"]) == ["12.06 - Peri", "Galeria"]


def test_change_root_needs_an_existing_folder(client, onedrive):
    assert client.post("/api/onedrive/root", json={"path": "Pessoal/Nada"}).status_code >= 400


def test_videos_come_in_with_duration(client, onedrive):
    scenario(onedrive)
    client.post("/api/onedrive/import")
    videos = [p for p in client.get("/api/photos").get_json() if p.get("video")]
    assert len(videos) == 1 and videos[0]["duration"] == 12  # 12,5 s arredonda para 12

def test_impossible_camera_date_is_ignored(client, onedrive):
    onedrive.image("IMG_20250814_072733_296.jpg", "root", taken="1971-08-14T08:27:33Z")
    client.post("/api/onedrive/import")
    assert not client.get("/api/photos").get_json()[0]["takenAt"].startswith("1971")


def test_new_account_must_choose_the_root_before_importing(anon_client, onedrive):
    anon_client.post("/api/onedrive/login")
    anon_client.post("/api/onedrive/login/poll")
    assert anon_client.get("/api/onedrive/status").get_json()["root"] is None
    assert anon_client.post("/api/onedrive/import").status_code == 409
    assert anon_client.post("/api/onedrive/sync").get_json() == {"changed": 0}
