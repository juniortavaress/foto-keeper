from flask import Blueprint, g, jsonify, request

from app.core.auth_decorator import COOKIE, login_required, session_user, set_cookie
from app.core.errors import ApiError
from app.core.rate_limit import record_failure, throttled
from app.services.auth import auth_service

auth_bp = Blueprint("auth", __name__)


def _body() -> dict:
    body = request.get_json(silent=True)
    return body if isinstance(body, dict) else {}


def _guard(prefix: str = "") -> str:
    ip = prefix + (request.remote_addr or "?")
    if throttled(ip):
        raise ApiError("Muitas tentativas. Aguarde um minuto.", 429)
    return ip


@auth_bp.get("/me")
def me():
    user = session_user()
    resp = jsonify(loggedIn=user is not None, user=user.to_dict() if user else None)
    resp.headers["Cache-Control"] = "no-store"
    # Renova o cookie a cada abertura: só sai da conta depois de 30 dias sem usar
    return set_cookie(resp, user) if user else resp


@auth_bp.post("/register")
def register():
    ip = _guard("register:")
    user = auth_service.register(_body())
    record_failure(ip)  # no máximo 5 contas novas por minuto do mesmo IP
    return set_cookie(jsonify(loggedIn=True, user=user.to_dict()), user), 201


@auth_bp.post("/login")
def login():
    ip = _guard()
    try:
        user = auth_service.authenticate(_body())
    except ApiError:
        record_failure(ip)
        raise
    return set_cookie(jsonify(loggedIn=True, user=user.to_dict()), user)


@auth_bp.post("/logout")
def logout():
    resp = jsonify(loggedIn=False)
    resp.delete_cookie(COOKIE)
    return resp


@auth_bp.patch("/me")
@login_required
def update_me():
    return jsonify(auth_service.update_profile(g.user, _body()).to_dict())


@auth_bp.post("/me/password")
@login_required
def change_password():
    ip = _guard()
    try:
        user = auth_service.change_password(g.user, _body())
    except ApiError as e:
        if e.status_code == 403:
            record_failure(ip)
        raise
    return set_cookie(jsonify(ok=True), user)
