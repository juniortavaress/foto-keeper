"""Ligação com a conta do OneDrive: login por código (como no microsoft.com/link) e renovação do acesso."""
from datetime import datetime, timedelta, timezone

from flask import current_app

from app.core.errors import ApiError
from app.core.extensions import db
from app.models import OneDriveAccount, PendingChange
from app.services.onedrive import graph

# Só leitura por enquanto: Files.ReadWrite entra quando o app passar a aplicar a fila, avisando antes.
SCOPE = "Files.Read offline_access"
DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code"


def current() -> OneDriveAccount:
    acc = db.session.get(OneDriveAccount, 1)
    if acc is None:
        acc = OneDriveAccount(id=1, import_state="idle")
        db.session.add(acc)
        db.session.flush()
    return acc


def _client() -> str:
    return current_app.config["ONEDRIVE_CLIENT_ID"]


def status() -> dict:
    acc = current()
    pending = PendingChange.query.filter(PendingChange.applied_at.is_(None)).count()
    db.session.commit()
    return {
        "connected": bool(acc.refresh_token), "owner": acc.owner, "pending": pending,
        "root": current_app.config["ONEDRIVE_ROOT"],
        "import": {"state": acc.import_state, "message": acc.import_message,
                   "at": acc.imported_at.isoformat() if acc.imported_at else None},
    }


def start_login() -> dict:
    """Pede um código à Microsoft. A pessoa digita em microsoft.com/link e o app fica perguntando (poll)."""
    code, data = graph.login("devicecode", {"client_id": _client(), "scope": SCOPE})
    if code >= 400:
        raise ApiError("A Microsoft não deu o código de login. Tente de novo.", 502)
    acc = current()
    acc.device_code = data["device_code"]
    db.session.commit()
    return {"userCode": data["user_code"], "url": data["verification_uri"],
            "expiresIn": data["expires_in"], "interval": data.get("interval", 5)}


def _save_tokens(acc: OneDriveAccount, data: dict) -> None:
    acc.access_token = data["access_token"]
    acc.refresh_token = data.get("refresh_token", acc.refresh_token)
    acc.expires_at = datetime.now(timezone.utc) + timedelta(seconds=int(data.get("expires_in", 3600)))


def poll_login() -> dict:
    """waiting = ainda não digitou; connected = pronto; expired = o código venceu."""
    acc = current()
    if not acc.device_code:
        raise ApiError("Peça um código de login primeiro.", 409)
    code, data = graph.login("token", {"client_id": _client(), "grant_type": DEVICE_GRANT,
                                       "device_code": acc.device_code})
    if code >= 400:
        error = data.get("error")
        if error in ("authorization_pending", "slow_down"):
            return {"state": "waiting"}
        acc.device_code = None
        db.session.commit()
        return {"state": "expired" if error == "expired_token" else "denied"}
    acc.device_code = None
    _save_tokens(acc, data)
    try:
        owner = graph.get_json(acc.access_token, "/me/drive?$select=owner").get("owner", {})
        acc.owner = (owner.get("user") or {}).get("displayName")
    except ApiError:
        acc.owner = None
    db.session.commit()
    return {"state": "connected"}


def disconnect() -> None:
    acc = current()
    acc.access_token = acc.refresh_token = acc.device_code = acc.owner = None
    acc.expires_at = None
    db.session.commit()


def token() -> str:
    """Acesso válido para o Graph; renova com o refresh token quando falta menos de 1 minuto."""
    acc = current()
    if not acc.refresh_token:
        raise ApiError("Conecte o OneDrive primeiro.", 409)
    if acc.access_token and acc.expires_at and acc.expires_at > datetime.now(timezone.utc) + timedelta(minutes=1):
        return acc.access_token
    code, data = graph.login("token", {"client_id": _client(), "grant_type": "refresh_token",
                                       "refresh_token": acc.refresh_token, "scope": SCOPE})
    if code >= 400:
        acc.access_token = acc.refresh_token = None
        db.session.commit()
        raise ApiError("O acesso ao OneDrive expirou. Conecte de novo.", 401)
    _save_tokens(acc, data)
    db.session.commit()
    return acc.access_token
