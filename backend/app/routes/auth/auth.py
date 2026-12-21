import hmac

from flask import Blueprint, current_app, jsonify, request

from app.core.auth_decorator import COOKIE, MAX_AGE, is_logged_in, serializer
from app.core.rate_limit import record_failure, throttled

auth_bp = Blueprint("auth", __name__)


@auth_bp.get("/me")
def me():
    resp = jsonify(loggedIn=is_logged_in())
    resp.headers["Cache-Control"] = "no-store"
    return resp


@auth_bp.post("/login")
def login():
    password = current_app.config["APP_PASSWORD"]
    if not password:
        return jsonify(error="Senha do app não configurada no servidor."), 503
    ip = request.remote_addr or "?"
    if throttled(ip):
        return jsonify(error="Muitas tentativas. Aguarde um minuto."), 429
    given = (request.get_json(silent=True) or {}).get("password")
    given = given.strip() if isinstance(given, str) else given
    if not isinstance(given, str) or not hmac.compare_digest(given.encode(), password.encode()):
        record_failure(ip)
        return jsonify(error="Senha incorreta."), 401
    resp = jsonify(loggedIn=True)
    resp.set_cookie(COOKIE, serializer().dumps("owner"), max_age=MAX_AGE,
                    httponly=True, samesite="Lax", secure=request.is_secure)
    return resp


@auth_bp.post("/logout")
def logout():
    resp = jsonify(loggedIn=False)
    resp.delete_cookie(COOKIE)
    return resp
