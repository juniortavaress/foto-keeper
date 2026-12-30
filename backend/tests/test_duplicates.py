from conftest import jpeg_bytes, make_folder, make_node, new_client, register, upload


def send(client, name, folder=None, album=None, **kw):
    return upload(client, folder, name=name, album_id=album, **kw).get_json()["photo"]["id"]


def groups(client):
    return [[p["id"] for p in g["photos"]] for g in client.get("/api/photos/duplicates").get_json()]


def resolve(client, keep, remove):
    return client.post("/api/photos/duplicates/resolve", json={"keep": keep, "remove": remove})


def test_lists_only_identical_files(client):
    trip = make_folder(client, "Viagem")
    a = send(client, "a.jpg")
    copy = send(client, "a (1).jpg", trip)
    send(client, "b.jpg", data=jpeg_bytes(color=(0, 0, 200)))
    assert groups(client) == [[a, copy]]


def test_keeping_one_sends_the_rest_to_the_trash_and_inherits_albums_and_favorite(client, onedrive):
    album = make_node(client, "Praia", "album")
    a, b = send(client, "a.jpg"), send(client, "b.jpg", album=album)
    client.post("/api/photos/favorite", json={"ids": [b], "value": True})
    assert resolve(client, [a], [b]).get_json() == {"changed": 1}
    assert groups(client) == []
    kept = client.get(f"/api/photos/{a}").get_json()
    assert kept["favorite"] and [x["name"] for x in kept["albums"]] == ["Praia"]
    assert [p["id"] for p in client.get("/api/photos?view=trash").get_json()] == [b]
    assert [i["name"] for i in onedrive.items.values() if i.get("deleted")] == ["b.jpg"]


def test_keeping_all_hides_the_group_until_another_copy_arrives(client):
    a, b = send(client, "a.jpg"), send(client, "b.jpg")
    assert resolve(client, [a, b], []).get_json() == {"changed": 0}
    assert groups(client) == []
    c = send(client, "c.jpg")
    assert groups(client) == [[a, b, c]]
    assert resolve(client, [a, b], [c]).get_json() == {"changed": 1}
    assert groups(client) == []


def test_never_removes_without_an_identical_copy_staying(client):
    a, b = send(client, "a.jpg"), send(client, "b.jpg")
    other = send(client, "c.jpg", data=jpeg_bytes(color=(0, 0, 200)))
    assert resolve(client, [], [a, b]).status_code == 422
    for keep, remove in (([other], [a]), ([a], [b, other]), ([a], [a, b]), ([a], []), ([999], [a])):
        assert resolve(client, keep, remove).status_code == 409
    assert client.get("/api/photos?view=trash").get_json() == []


def test_each_account_sees_only_its_own(client, app):
    a, b = send(client, "a.jpg"), send(client, "b.jpg")
    other = new_client(app)
    register(other, email="outra@exemplo.com")
    assert groups(other) == []
    assert resolve(other, [a], [b]).status_code == 409
