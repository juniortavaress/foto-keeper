from flask import Blueprint, current_app, jsonify

from app.core.auth_decorator import login_required
from app.services.onedrive import account, change_log, importer

onedrive_bp = Blueprint("onedrive", __name__)


@onedrive_bp.get("/status")
@login_required
def status():
    return jsonify(account.status())


@onedrive_bp.get("/changes")
@login_required
def changes():
    return jsonify(change_log.list_pending())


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
