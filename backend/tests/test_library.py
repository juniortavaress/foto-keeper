"""Álbuns e coleções do app, e o básico (login, health)."""
from conftest import make_node, upload


def test_everything_needs_login(anon):
    for path in ("/api/nodes", "/api/folders", "/api/photos", "/api/onedrive/status"):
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
    make_node(client, "Comidas", "album")

    root = client.get("/api/nodes").get_json()
    assert [c["name"] for c in root["children"]] == ["2026", "Comidas"]
    assert root["children"][0]["albums"] == 2 and root["children"][0]["collections"] == 1
    assert root["loose"] == {"photos": 0, "covers": []}

    inside = client.get(f"/api/nodes/{trips}").get_json()
    assert [p["name"] for p in inside["path"]] == ["2026", "Viagens"]
    tree = client.get("/api/nodes/tree").get_json()
    assert tree[0]["children"][0]["name"] == "Viagens"


def test_collections_and_albums_live_only_in_the_app_until_a_photo_arrives(client, onedrive):
    year = make_node(client, "2026", "collection")
    album = make_node(client, "Peri", "album", year)
    assert not any(i.get("folder") and i["name"] in ("2026", "Peri") for i in onedrive.items.values())
    assert onedrive.bundles == {}
    upload(client, album_id=album)
    assert [b["name"] for b in onedrive.bundles.values()] == ["Peri"]  # nasceu com a primeira foto
    assert client.get(f"/api/nodes/{album}").get_json()["node"]["inOneDrive"] is True


def test_years_come_newest_first_and_can_sit_anywhere(client):
    make_node(client, "2025", "collection")
    make_node(client, "2026", "collection")
    family = make_node(client, "Família", "collection")
    make_node(client, "2024", "collection", family)
    names = [c["name"] for c in client.get("/api/nodes").get_json()["children"]]
    assert names == ["2026", "2025", "Família"]


def test_create_validates(client):
    album = make_node(client, "Peri", "album")
    assert client.post("/api/nodes", json={"name": "", "kind": "album"}).status_code == 422
    assert client.post("/api/nodes", json={"name": "a/b", "kind": "album"}).status_code == 422
    assert client.post("/api/nodes", json={"name": "X", "kind": "virtual"}).status_code == 422
    assert client.post("/api/nodes", json={"name": "peri", "kind": "album"}).status_code == 409
    r = client.post("/api/nodes", json={"name": "Dentro", "kind": "album", "parentId": album})
    assert r.status_code == 422 and "coleção" in r.get_json()["error"]


def test_move_and_rename_stay_in_the_app(client):
    a = make_node(client, "2026", "collection")
    b = make_node(client, "Viagens", "collection")
    assert client.patch(f"/api/nodes/{b}", json={"parentId": a, "name": "Passeios"}).status_code == 200
    assert [p["name"] for p in client.get(f"/api/nodes/{b}").get_json()["path"]] == ["2026", "Passeios"]
    assert client.patch(f"/api/nodes/{a}", json={"parentId": b}).status_code == 422  # dentro dela mesma


def test_deleting_an_album_keeps_the_photos(client):
    year = make_node(client, "2026", "collection")
    album = make_node(client, "Peri", "album", year)
    pid = upload(client, album_id=album).get_json()["photo"]["id"]
    assert client.delete(f"/api/nodes/{year}").status_code == 409  # coleção com coisa dentro
    assert client.delete(f"/api/nodes/{album}").status_code == 204
    assert client.get(f"/api/photos/{pid}").status_code == 200
    assert client.get("/api/nodes").get_json()["loose"]["photos"] == 1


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


def test_reorder_albums_and_collections(client):
    ids = [client.post("/api/nodes", json={"name": n, "kind": "album"}).get_json()["id"] for n in ("A", "B")]
    col = client.post("/api/nodes", json={"name": "Col", "kind": "collection"}).get_json()["id"]
    names = lambda: [n["name"] for n in client.get("/api/nodes").get_json()["children"]]  # noqa: E731
    assert names() == ["Col", "A", "B"]
    assert client.post("/api/nodes/reorder", json={"parentId": None, "ids": [col, ids[1], ids[0]]}).status_code == 200
    assert names() == ["Col", "B", "A"]
    assert client.post("/api/nodes/reorder", json={"parentId": None, "ids": ids}).status_code == 400
