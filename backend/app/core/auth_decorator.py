"""Login do dono: a galeria é privada, tudo exige o cookie assinado da sessão."""
import hashlib
import hmac
from functools import wraps

from flask import current_app, jsonify, request
from itsdangerous import BadSignature, URLSafeTimedSerializer

COOKIE = "session"
MAX_AGE = 60 * 60 * 24 * 30


def serializer() -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(current_app.config["SECRET_KEY"], salt="owner")


def derive_secret(password: str) -> str:
    return hmac.new(b"foto-keeper", password.encode(), hashlib.sha256).hexdigest()


def is_logged_in() -> bool:
    token = request.cookies.get(COOKIE)
    if not token:
        return False
    try:
        return serializer().loads(token, max_age=MAX_AGE) == "owner"
    except BadSignature:
        return False


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if not current_app.config["APP_PASSWORD"]:
            return jsonify(error="Senha do app não configurada no servidor."), 503
        if not is_logged_in():
            return jsonify(error="Entre para ver as fotos."), 401
        return fn(*args, **kwargs)

    return wrapper
