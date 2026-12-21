from flask import Blueprint, current_app, jsonify, request

from app.core.auth_decorator import login_required
from app.services.onedrive import account, change_log, importer, sync

onedrive_bp = Blueprint("onedrive", __name__)


@onedrive_bp.get("/status")
@login_required
def status():
    return jsonify(account.status())


@onedrive_bp.get("/changes")
@login_required
def changes():
    return jsonify(change_log.history())


@onedrive_bp.post("/login")
@login_required
def start_login():
    return jsonify(account.start_login())


@onedrive_bp.post("/login/poll")
@login_required
def poll_login():
    return jsonify(account.poll_login())


@onedrive_bp.post("/logout")
@login_required
def logout():
    account.disconnect()
    return "", 204


@onedrive_bp.post("/import")
@login_required
def start_import():
    return jsonify(importer.start(background=not current_app.testing)), 202


@onedrive_bp.post("/sync")
@login_required
def sync_now():
    """Traz o que mudou direto no OneDrive. A tela chama ao abrir e de tempos em tempos."""
    return jsonify(sync.run())


@onedrive_bp.get("/folders")
@login_required
def folders():
    """Subpastas de um caminho do OneDrive, para escolher a pasta mãe."""
    return jsonify(account.folders_in(request.args.get("path", "")))


@onedrive_bp.post("/root")
@login_required
def change_root():
    body = request.get_json(silent=True) or {}
    return jsonify(importer.change_root(body.get("path"), background=not current_app.testing)), 202
