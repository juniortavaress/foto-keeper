from flask import Blueprint, jsonify

from app.core.auth_decorator import login_required
from app.services.onedrive import change_log

onedrive_bp = Blueprint("onedrive", __name__)


@onedrive_bp.get("/status")
@login_required
def status():
    return jsonify(change_log.status())


@onedrive_bp.get("/changes")
@login_required
def changes():
    return jsonify(change_log.list_pending())
