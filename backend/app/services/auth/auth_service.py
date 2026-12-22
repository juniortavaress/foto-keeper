"""Contas: criar, entrar, mudar nome e senha. Senha guardada só como hash (scrypt do werkzeug)."""
import re

from werkzeug.security import check_password_hash, generate_password_hash

from app.core.errors import ApiError
from app.core.extensions import db
from app.models import User

EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
MIN_PASSWORD = 8
# Hash de mentira para conferir senha mesmo sem conta: a resposta leva o mesmo tempo e não entrega quem existe.
_DUMMY = generate_password_hash("nenhuma-conta")


def _email(value) -> str:
    email = value.strip().lower() if isinstance(value, str) else ""
    if len(email) > 254 or not EMAIL.match(email):
        raise ApiError("Digite um e-mail válido.")
    return email


def _name(value) -> str:
    name = " ".join(value.split()) if isinstance(value, str) else ""
    if not name or len(name) > 80:
        raise ApiError("Digite seu nome (até 80 letras).")
    return name


def _password(value) -> str:
    if not isinstance(value, str) or len(value) < MIN_PASSWORD or len(value) > 200:
        raise ApiError(f"A senha precisa ter pelo menos {MIN_PASSWORD} caracteres.")
    return value


def register(body: dict) -> User:
    name, email, password = _name(body.get("name")), _email(body.get("email")), _password(body.get("password"))
    if User.query.filter_by(email=email).first():
        raise ApiError("Já existe uma conta com esse e-mail.", 409)
    user = User(name=name, email=email, password_hash=generate_password_hash(password))
    db.session.add(user)
    db.session.commit()
    return user


def authenticate(body: dict) -> User:
    email = body.get("email").strip().lower() if isinstance(body.get("email"), str) else ""
    password = body.get("password") if isinstance(body.get("password"), str) else ""
    user = User.query.filter_by(email=email).first() if email else None
    if not check_password_hash(user.password_hash if user else _DUMMY, password) or user is None:
        raise ApiError("E-mail ou senha incorretos.", 401)
    return user


def update_profile(user: User, body: dict) -> User:
    if "name" in body:
        user.name = _name(body["name"])
    db.session.commit()
    return user


def change_password(user: User, body: dict) -> User:
    current = body.get("current") if isinstance(body.get("current"), str) else ""
    if not check_password_hash(user.password_hash, current):
        raise ApiError("A senha atual está errada.", 403)
    user.password_hash = generate_password_hash(_password(body.get("new")))
    user.session_version += 1  # os outros aparelhos saem; este recebe um cookie novo
    db.session.commit()
    return user
