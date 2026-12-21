import os

from flask import Flask
from flask_compress import Compress
from werkzeug.middleware.proxy_fix import ProxyFix

from app.core import storage
from app.core.auth_decorator import derive_secret
from app.core.errors import register_error_handlers
from app.core.extensions import db, migrate

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def database_uri(url: str) -> str:
    """O SQLAlchemy precisa do driver na URL: postgres:// (como o Supabase dá) vira psycopg v3."""
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


def create_app(config: dict | None = None) -> Flask:
    app = Flask(__name__, static_folder=None)
    password = os.environ.get("APP_PASSWORD", "").strip()  # valor colado costuma vir com espaço no fim
    data_dir = os.path.normpath(os.path.join(ROOT, os.environ.get("DATA_DIR", "data")))
    app.config.update(
        APP_PASSWORD=password,
        SECRET_KEY=os.environ.get("SECRET_KEY") or derive_secret(password or "unset"),
        DATA_DIR=data_dir,
        MAX_CONTENT_LENGTH=60 * 1024 * 1024,  # uma foto por pedido; as grandes do celular passam
        SQLALCHEMY_DATABASE_URI=os.environ.get("DATABASE_URL", ""),
        # prepare_threshold=None: o pooler do Supabase não guarda prepared statements entre clientes.
        SQLALCHEMY_ENGINE_OPTIONS={"pool_pre_ping": True, "pool_size": 5, "max_overflow": 5,
                                   "connect_args": {"prepare_threshold": None, "connect_timeout": 10}},
        # Cache das imagens no disco: limite total e quanto tempo a versão de tela fica sem uso.
        PHOTO_CACHE_MB=int(os.environ.get("PHOTO_CACHE_MB", "2048")),
        PHOTO_CACHE_LARGE_AGE=3600,
        # App público da Microsoft para login por código; pasta do OneDrive que o app espelha.
        ONEDRIVE_CLIENT_ID=os.environ.get("ONEDRIVE_CLIENT_ID", "14d82eec-204b-4c2f-b7e8-296a70dab67e"),
        ONEDRIVE_ROOT=os.environ.get("ONEDRIVE_ROOT", "Pessoal/Fotos").strip("/"),
    )
    app.config.update(config or {})
    app.config.setdefault("PHOTO_DIR", os.path.join(app.config["DATA_DIR"], "photos"))
    if not app.config["SQLALCHEMY_DATABASE_URI"]:
        raise RuntimeError("DATABASE_URL não definido")
    app.config["SQLALCHEMY_DATABASE_URI"] = database_uri(app.config["SQLALCHEMY_DATABASE_URI"])

    proxies = int(os.environ.get("TRUSTED_PROXIES", "1"))  # proxies na frente (Vercel + Render = 2); 0 = nenhum
    if proxies:
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=proxies, x_proto=proxies, x_host=proxies)
    Compress(app)
    db.init_app(app)
    migrate.init_app(app, db)
    app.extensions["storage"] = storage.from_config(app.config)
    register_error_handlers(app)

    from app.routes.auth.auth import auth_bp
    from app.routes.core.health import health_bp
    from app.routes.folders.folders import folders_bp
    from app.routes.library.nodes import library_bp
    from app.routes.onedrive.onedrive import onedrive_bp
    from app.routes.photos.photos import photos_bp

    app.register_blueprint(auth_bp, url_prefix="/api")
    app.register_blueprint(health_bp, url_prefix="/api")
    app.register_blueprint(folders_bp, url_prefix="/api/folders")
    app.register_blueprint(library_bp, url_prefix="/api/nodes")
    app.register_blueprint(photos_bp, url_prefix="/api")
    app.register_blueprint(onedrive_bp, url_prefix="/api/onedrive")
    return app
