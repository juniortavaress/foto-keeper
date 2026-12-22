import io
import os

import pytest
from flask_migrate import upgrade
from PIL import Image
from sqlalchemy import create_engine, text

from app import create_app, database_uri
from app.core import rate_limit
from app.core.extensions import db
from app.services.onedrive import graph
from fake_onedrive import FakeOneDrive

PASSWORD = "s3cret-123"
EMAIL = "dono@exemplo.com"

# Banco separado, nunca o de desenvolvimento. Criado na primeira execução se não existir.
TEST_DATABASE_URL = database_uri(os.environ.get(
    "TEST_DATABASE_URL", "postgresql+psycopg://postgres:postgres@localhost:5432/fotos_test"))
MIGRATIONS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "migrations")
TABLES = "onedrive_account, pending_changes, album_photos, photos, nodes, folders, users"


def make_config(tmp_path, **extra) -> dict:
    return {
        "TESTING": True,
        "SECRET_KEY": "chave-dos-testes-1234567890",
        "COMPRESS_MIN_SIZE": 0,
        "SQLALCHEMY_DATABASE_URI": TEST_DATABASE_URL,
        "DATA_DIR": str(tmp_path),
        "PHOTO_DIR": str(tmp_path / "photos"),
        **extra,
    }


def _create_database_if_missing():
    base, name = TEST_DATABASE_URL.rsplit("/", 1)
    engine = create_engine(f"{base}/postgres", isolation_level="AUTOCOMMIT")
    with engine.connect() as conn:
        if not conn.execute(text("SELECT 1 FROM pg_database WHERE datname = :n"), {"n": name}).scalar():
            conn.execute(text(f'CREATE DATABASE "{name}"'))
    engine.dispose()


@pytest.fixture(scope="session", autouse=True)
def schema(tmp_path_factory):
    """Esquema novo, a partir das migrations, uma vez por execução."""
    _create_database_if_missing()
    app = create_app(make_config(tmp_path_factory.mktemp("schema")))
    with app.app_context():
        db.session.execute(text(f"DROP TABLE IF EXISTS {TABLES}, alembic_version CASCADE"))
        db.session.commit()
        upgrade(directory=MIGRATIONS)
        db.engine.dispose()


@pytest.fixture(autouse=True)
def clean_tables(schema):
    rate_limit.failures.clear()
    engine = create_engine(TEST_DATABASE_URL)
    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {TABLES} RESTART IDENTITY CASCADE"))
    engine.dispose()


@pytest.fixture
def app(tmp_path):
    application = create_app(make_config(tmp_path))
    yield application
    with application.app_context():
        db.engine.dispose()


def new_client(app):
    """Cliente como o app: manda o cabeçalho que prova que o pedido veio do próprio app (CSRF)."""
    c = app.test_client()
    c.environ_base["HTTP_X_REQUESTED_WITH"] = "photo-keeper"
    return c


def register(c, email=EMAIL, name="Dono", password=PASSWORD):
    r = c.post("/api/register", json={"name": name, "email": email, "password": password})
    assert r.status_code == 201, r.get_json()
    return r


@pytest.fixture
def anon(app):
    return new_client(app)


@pytest.fixture
def onedrive(monkeypatch):
    """OneDrive de mentira no lugar da Microsoft (nenhum teste fala com a internet)."""
    fake = FakeOneDrive()
    monkeypatch.setattr(graph, "send", fake.send)
    return fake


@pytest.fixture
def anon_client(app, onedrive):
    """Logado no app (conta nova), mas sem OneDrive conectado."""
    c = new_client(app)
    register(c)
    return c


@pytest.fixture
def client(anon_client):
    """Logado no app, com o OneDrive conectado e a pasta mãe escolhida."""
    assert anon_client.post("/api/onedrive/login").status_code == 200
    assert anon_client.post("/api/onedrive/login/poll").get_json() == {"state": "connected"}
    assert anon_client.post("/api/onedrive/root", json={"path": "Pessoal/Fotos"}).status_code == 202
    return anon_client


def jpeg_bytes(size=(1200, 900), color=(200, 30, 30), date="2026:12:06 10:30:00", model="Galaxy S24"):
    """JPEG com data e câmera no EXIF, como vem do celular."""
    img = Image.new("RGB", size, color)
    exif = Image.Exif()
    exif[272] = model
    exif[271] = "samsung"
    exif.get_ifd(0x8769)[36867] = date
    buf = io.BytesIO()
    img.save(buf, "JPEG", exif=exif)
    return buf.getvalue()


def make_node(client, name, kind, parent=None):
    r = client.post("/api/nodes", json={"name": name, "kind": kind, "parentId": parent})
    assert r.status_code == 201, r.get_json()
    return r.get_json()["id"]


def make_folder(client, name, parent=None):
    r = client.post("/api/folders", json={"name": name, "parentId": parent})
    assert r.status_code == 201, r.get_json()
    return r.get_json()["id"]


def upload(client, folder_id=None, name="IMG_001.jpg", data=None, album_id=None):
    data = data if data is not None else jpeg_bytes()
    form = {"file": (io.BytesIO(data), name)}
    if folder_id:
        form["folderId"] = str(folder_id)
    if album_id:
        form["albumId"] = str(album_id)
    return client.post("/api/photos/upload", data=form, content_type="multipart/form-data")
