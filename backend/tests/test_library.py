from conftest import make_node, upload


def test_everything_needs_login(anon):
    for path in ("/api/nodes", "/api/photos", "/api/onedrive/status"):
        assert anon.get(path).status_code == 401


def test_health_is_public(anon):
    r = anon.get("/api/health")
    assert r.status_code == 200 and r.get_json() == {"status": "ok"}
    assert r.headers["Cache-Control"] == "no-store"


def test_unknown_api_route_is_a_json_404(client):
    r = client.get("/api/nada")
    assert r.status_code == 404 and "error" in r.get_json()


def test_tree_of_collections_and_albums(client):
    year = make_node(client, "2026", "collection")
    trips = make_node(client, "Viagens", "collection", year)
    make_node(client, "Peri", "album", trips)
    make_node(client, "Galeria", "album", year)
    make_node(client, "Comidas", "virtual")

    root = client.get("/api/nodes").get_json()
    assert [c["name"] for c in root["children"]] == ["2026", "Comidas"]
    assert root["children"][0]["albums"] == 2 and root["children"][0]["collections"] == 1

    inside = client.get(f"/api/nodes/{trips}").get_json()
    assert [p["name"] for p in inside["path"]] == ["2026", "Viagens"]
    assert inside["node"]["folder"] == "Fotos/2026/Viagens"

    tree = client.get("/api/nodes/tree").get_json()
    assert tree[0]["children"][0]["name"] == "Viagens"


def test_years_come_newest_first_and_can_sit_anywhere(client):
    make_node(client, "2025", "collection")
    make_node(client, "2026", "collection")
    family = make_node(client, "Família", "collection")
    make_node(client, "2024", "collection", family)  # um ano dentro de outra coleção também vale
    names = [c["name"] for c in client.get("/api/nodes").get_json()["children"]]
    assert names == ["2026", "2025", "Família"]


def test_create_validates(client):
    album = make_node(client, "Peri", "album")
    assert client.post("/api/nodes", json={"name": "", "kind": "album"}).status_code == 422
    assert client.post("/api/nodes", json={"name": "a/b", "kind": "album"}).status_code == 422
    assert client.post("/api/nodes", json={"name": "X", "kind": "pasta"}).status_code == 422
    assert client.post("/api/nodes", json={"name": "peri", "kind": "album"}).status_code == 409
    r = client.post("/api/nodes", json={"name": "Dentro", "kind": "album", "parentId": album})
    assert r.status_code == 422 and "coleção" in r.get_json()["error"]


def test_creating_makes_the_folders_in_onedrive(client, onedrive):
    year = make_node(client, "2026", "collection")
    make_node(client, "Peri", "album", year)
    make_node(client, "Comidas", "virtual")
    folders = sorted(onedrive.path(i["id"]) for i in onedrive.items.values() if i.get("folder"))
    assert folders == ["Fotos", "Fotos/2026", "Fotos/2026/Peri"]  # álbum só de fotos não vira pasta
    summaries = [c["summary"] for c in client.get("/api/onedrive/changes").get_json()]
    assert 'Pasta "Fotos/2026/Peri" criada' in summaries


def test_move_a_collection_moves_its_folder(client, onedrive):
    a = make_node(client, "2026", "collection")
    b = make_node(client, "Viagens", "collection")
    assert client.patch(f"/api/nodes/{b}", json={"parentId": a}).status_code == 200
    viagens = next(i for i in onedrive.items.values() if i["name"] == "Viagens")
    assert onedrive.path(viagens["id"]) == "Fotos/2026/Viagens"
    assert client.patch(f"/api/nodes/{a}", json={"parentId": b}).status_code == 422  # dentro dela mesma


def test_rename_renames_the_folder(client, onedrive):
    album = make_node(client, "Peri", "album")
    assert client.patch(f"/api/nodes/{album}", json={"name": "Peri 2026"}).get_json()["name"] == "Peri 2026"
    assert any(i["name"] == "Peri 2026" and i.get("folder") for i in onedrive.items.values())


def test_delete_rules(client, onedrive):
    year = make_node(client, "2026", "collection")
    album = make_node(client, "Peri", "album", year)
    assert client.delete(f"/api/nodes/{year}").status_code == 409
    assert upload(client, album).status_code == 201
    assert client.delete(f"/api/nodes/{album}").status_code == 409
    food = make_node(client, "Comidas", "virtual")
    assert client.delete(f"/api/nodes/{food}").status_code == 204
    empty = make_node(client, "Vazio", "album", year)
    assert client.delete(f"/api/nodes/{empty}").status_code == 204
    assert not any(i["name"] == "Vazio" and not i.get("deleted") for i in onedrive.items.values())


def test_login_and_logout(anon):
    assert anon.get("/api/me").get_json() == {"loggedIn": False}
    assert anon.post("/api/login", json={"password": "errada"}).status_code == 401
    assert anon.post("/api/login", json={"password": "s3cret"}).get_json() == {"loggedIn": True}
    assert anon.get("/api/me").get_json() == {"loggedIn": True}
    anon.post("/api/logout")
    assert anon.get("/api/nodes").status_code == 401


def test_login_is_throttled(anon):
    for _ in range(5):
        anon.post("/api/login", json={"password": "errada"})
    assert anon.post("/api/login", json={"password": "s3cret"}).status_code == 429
