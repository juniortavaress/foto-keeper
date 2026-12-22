"""Contas: criar, entrar, sair, trocar senha, e cada conta só enxerga e mexe no que é dela."""
from conftest import EMAIL, PASSWORD, make_folder, make_node, new_client, register, upload


def test_register_login_and_logout(anon):
    assert anon.get("/api/me").get_json() == {"loggedIn": False, "user": None}
    assert anon.get("/api/nodes").status_code == 401
    me = register(anon, email=" Dono@Exemplo.com ").get_json()["user"]
    assert me["email"] == EMAIL and me["name"] == "Dono"
    assert anon.get("/api/me").get_json()["loggedIn"] is True
    anon.post("/api/logout")
    assert anon.get("/api/nodes").status_code == 401
    assert anon.post("/api/login", json={"email": EMAIL, "password": "errada-123"}).status_code == 401
    assert anon.post("/api/login", json={"email": "ninguem@x.com", "password": PASSWORD}).status_code == 401
    assert anon.post("/api/login", json={"email": EMAIL.upper(), "password": PASSWORD}).status_code == 200
    assert anon.get("/api/nodes").status_code == 200


def test_register_validates_and_never_repeats_email(anon, app):
    assert anon.post("/api/register", json={"name": "A", "email": "nao-e-email", "password": PASSWORD}).status_code == 422
    assert anon.post("/api/register", json={"name": "A", "email": "a@b.com", "password": "curta"}).status_code == 422
    assert anon.post("/api/register", json={"name": "", "email": "a@b.com", "password": PASSWORD}).status_code == 422
    assert anon.post("/api/register", json=["lista"]).status_code == 422
    register(anon)
    other = new_client(app)
    assert other.post("/api/register", json={"name": "B", "email": EMAIL, "password": PASSWORD}).status_code == 409


def test_login_is_throttled(anon):
    register(anon)
    for _ in range(5):
        anon.post("/api/login", json={"email": EMAIL, "password": "errada-123"})
    assert anon.post("/api/login", json={"email": EMAIL, "password": PASSWORD}).status_code == 429


def test_requests_from_other_sites_are_refused(app):
    c = app.test_client()  # sem o cabeçalho do app, como um formulário de outro site
    assert c.post("/api/register", json={"name": "A", "email": "a@b.com", "password": PASSWORD}).status_code == 403
    assert c.get("/api/me").status_code == 200


def test_forged_or_old_cookie_does_not_enter(anon, app):
    register(anon)
    forged = new_client(app)
    forged.set_cookie("session", "eyJ1IjoxLCJ2IjoxfQ.forjado.assinatura")
    assert forged.get("/api/nodes").status_code == 401
    # Trocar a senha derruba as outras sessões, mas não a de quem trocou.
    phone = new_client(app)
    assert phone.post("/api/login", json={"email": EMAIL, "password": PASSWORD}).status_code == 200
    assert anon.post("/api/me/password", json={"current": "errada-123", "new": "nova-senha-1"}).status_code == 403
    assert anon.post("/api/me/password", json={"current": PASSWORD, "new": "nova-senha-1"}).status_code == 200
    assert anon.get("/api/nodes").status_code == 200
    assert phone.get("/api/nodes").status_code == 401


def test_change_name(anon):
    register(anon)
    assert anon.patch("/api/me", json={"name": "  Novo   Nome "}).get_json()["name"] == "Novo Nome"
    assert anon.patch("/api/me", json={"email": "x@y.com", "name": "Outro"}).get_json()["email"] == EMAIL


def test_each_account_sees_and_touches_only_its_own_data(client, app, onedrive):
    mine_folder = make_folder(client, "Minha")
    mine_album = make_node(client, "Meu álbum", "album")
    pid = upload(client, folder_id=mine_folder).get_json()["photo"]["id"]

    other = new_client(app)
    register(other, email="outra@exemplo.com", name="Outra")
    # Não vê nada
    assert other.get("/api/nodes").get_json()["children"] == []
    assert other.get("/api/photos").get_json() == []
    assert other.get("/api/folders").get_json()["folders"] == []
    assert other.get("/api/folders/tree").get_json() == []
    assert other.get("/api/onedrive/status").get_json()["connected"] is False
    assert other.get("/api/onedrive/changes").get_json() == []
    # Nem pelo id
    assert other.get(f"/api/photos/{pid}").status_code == 404
    assert other.get(f"/api/photos/{pid}/thumb").status_code == 404
    assert other.get(f"/api/nodes/{mine_album}").status_code == 404
    assert other.get(f"/api/folders/{mine_folder}").status_code == 404
    # E não mexe
    assert other.patch(f"/api/nodes/{mine_album}", json={"name": "Roubado"}).status_code == 404
    assert other.delete(f"/api/nodes/{mine_album}").status_code == 404
    assert other.patch(f"/api/folders/{mine_folder}", json={"name": "Roubada"}).status_code == 404
    assert other.post("/api/photos/favorite", json={"ids": [pid], "value": True}).status_code == 404
    assert other.post("/api/photos/trash", json={"ids": [pid]}).status_code == 404
    theirs = make_node(other, "Dela", "album")
    assert other.post("/api/photos/add", json={"ids": [pid], "nodeId": theirs}).status_code == 404
    assert client.post("/api/photos/add", json={"ids": [pid], "nodeId": theirs}).status_code == 404
    assert other.post("/api/nodes/reorder", json={"parentId": None, "ids": [mine_album, theirs]}).status_code == 400
    other.post("/api/onedrive/login")
    assert other.post("/api/onedrive/login/poll").get_json() == {"state": "connected"}
    assert other.post("/api/onedrive/root", json={"path": "Pessoal/Fotos"}).status_code == 202
    their_folder = make_folder(other, "Dela")
    assert client.post("/api/photos/move", json={"ids": [pid], "folderId": their_folder}).status_code == 404
    assert client.post("/api/folders", json={"name": "X", "parentId": their_folder}).status_code == 404
    # O dono continua com tudo igual
    assert client.get(f"/api/photos/{pid}").get_json()["favorite"] is False
    assert client.get(f"/api/photos/{pid}").get_json()["deletedAt"] is None
    assert [n["name"] for n in client.get("/api/nodes").get_json()["children"]] == ["Meu álbum"]
    assert [f["name"] for f in client.get("/api/folders").get_json()["folders"]] == ["Minha"]
