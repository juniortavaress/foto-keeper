from flask import Blueprint, jsonify, request

from app.core.auth_decorator import login_required
from app.services.library import node_service

library_bp = Blueprint("library", __name__)


def _body() -> dict:
    return request.get_json(silent=True) or {}


@library_bp.get("")
@login_required
def root():
    return jsonify(node_service.children_of(None))


@library_bp.get("/tree")
@login_required
def tree():
    return jsonify(node_service.tree())


@library_bp.get("/<int:node_id>")
@login_required
def show(node_id):
    return jsonify(node_service.children_of(node_id))


@library_bp.post("")
@login_required
def create():
    return jsonify(node_service.create(_body())), 201


@library_bp.patch("/<int:node_id>")
@login_required
def update(node_id):
    return jsonify(node_service.update(node_id, _body()))


@library_bp.delete("/<int:node_id>")
@login_required
def delete(node_id):
    node_service.delete(node_id)
    return "", 204


@library_bp.post("/reorder")
@login_required
def reorder():
    body = _body()
    return jsonify(node_service.reorder(body.get("parentId"), body.get("ids")))
