from flask import Blueprint, jsonify, request

from app.core.auth_decorator import login_required
from app.services.folders import folder_service

folders_bp = Blueprint("folders", __name__)


def _body() -> dict:
    return request.get_json(silent=True) or {}


@folders_bp.get("")
@login_required
def root():
    return jsonify(folder_service.children_of(None))


@folders_bp.get("/tree")
@login_required
def tree():
    return jsonify(folder_service.tree())


@folders_bp.get("/<int:folder_id>")
@login_required
def show(folder_id):
    return jsonify(folder_service.children_of(folder_id))


@folders_bp.post("")
@login_required
def create():
    return jsonify(folder_service.create(_body())), 201


@folders_bp.patch("/<int:folder_id>")
@login_required
def update(folder_id):
    return jsonify(folder_service.update(folder_id, _body()))


@folders_bp.delete("/<int:folder_id>")
@login_required
def delete(folder_id):
    folder_service.delete(folder_id, request.args.get("withPhotos") == "1", request.args.get("opId"))
    return "", 204


@folders_bp.get("/progress/<op_id>")
@login_required
def progress(op_id):
    """Andamento de apagar pasta: {"pct", "step"} ("3/10" = foto 3 de 10 indo para a lixeira)."""
    return jsonify(folder_service.delete_progress(op_id))


@folders_bp.post("/reorder")
@login_required
def reorder():
    body = _body()
    return jsonify(folder_service.reorder(body.get("parentId"), body.get("ids")))
