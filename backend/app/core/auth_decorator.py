"""Sessão: cookie assinado com o id do usuário e a versão da sessão (trocar a senha derruba as outras)."""
from functools import wraps

from flask import current_app, g, request
from itsdangerous import BadSignature, URLSafeTimedSerializer

from app.core.errors import ApiError
from app.core.extensions import db
from app.core.tenant import set_user
from app.models import User

COOKIE = "session"
MAX_AGE = 60 * 60 * 24 * 30


def serializer() -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(current_app.config["SECRET_KEY"], salt="user-session")


def session_token(user: User) -> str:
    return serializer().dumps({"u": user.id, "v": user.session_version})


def set_cookie(resp, user: User):
    resp.set_cookie(COOKIE, session_token(user), max_age=MAX_AGE, httponly=True, samesite="Lax",
                    secure=request.is_secure)
    return resp


def session_user() -> User | None:
    """Usuário do cookie, se a assinatura e a versão ainda valem."""
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    try:
        data = serializer().loads(token, max_age=MAX_AGE)
    except BadSignature:
        return None
    if not isinstance(data, dict) or not isinstance(data.get("u"), int):
        return None
    user = db.session.get(User, data["u"])
    if user is None or user.session_version != data.get("v"):
        return None
    return user


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = session_user()
        if user is None:
            raise ApiError("Entre para ver as fotos.", 401)
        g.user = user
        set_user(user.id)  # a partir daqui toda consulta vê só os dados dele (core/tenant.py)
        return fn(*args, **kwargs)

    return wrapper
