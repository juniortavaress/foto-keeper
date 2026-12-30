import base64
from urllib.parse import quote

from flask import Blueprint, Response, abort, jsonify, redirect, request

from app.core.auth_decorator import login_required
from app.services.photos import duplicate_service, photo_service

photos_bp = Blueprint("photos", __name__)

SIZES = {"thumb": "t", "large": "l", "original": "o"}


def _body() -> dict:
    return request.get_json(silent=True) or {}


@photos_bp.get("/photos")
@login_required
def list_view():
    return jsonify(photo_service.list_view(request.args.get("view", "all")))


@photos_bp.get("/nodes/<int:node_id>/photos")
@login_required
def list_album(node_id):
    return jsonify(photo_service.list_album(node_id))


@photos_bp.post("/photos/upload")
@login_required
def upload():
    """Uma foto por pedido (campo `file`), para a barra de progresso andar foto a foto."""
    form = request.form
    result = photo_service.upload(form.get("folderId"), form.get("albumId"), request.files.get("file"),
                                  form.get("lastModified"), form.get("subPath"), form.get("uploadId"))
    return jsonify(result), 200 if result["skipped"] else 201


@photos_bp.get("/photos/upload/<upload_id>")
@login_required
def upload_progress(upload_id):
    """% do envio para o OneDrive, consultado pela tela enquanto o envio acontece."""
    return jsonify({"pct": photo_service.upload_progress(upload_id)})


@photos_bp.get("/photos/<int:photo_id>")
@login_required
def show(photo_id):
    return jsonify(photo_service.detail(photo_service.get(photo_id)))


@photos_bp.get("/photos/<int:photo_id>/<size>")
@login_required
def file(photo_id, size):
    if size not in SIZES:
        abort(404)
    photo = photo_service.get(photo_id)
    data, link = photo_service.read_file(photo, SIZES[size], inline=request.args.get("inline") == "1")
    if link:  # o navegador busca direto no OneDrive
        resp = redirect(link)
        # Curto: o backend já guarda o link por até 50 min; somar mais 50 aqui abria link vencido
        resp.headers["Cache-Control"] = "private, max-age=300"
        return resp
    # Miniatura do OneDrive vem em JPEG; as geradas aqui, em WebP
    mime = "image/jpeg" if data[:2] == b"\xff\xd8" else "image/webp"
    resp = Response(data, mimetype=photo.mime if size == "original" else mime)
    # Privado: só o navegador da pessoa guarda; o arquivo de um token nunca muda.
    resp.headers["Cache-Control"] = "private, max-age=31536000, immutable"
    if size == "original":
        resp.headers["Content-Disposition"] = f"attachment; filename*=UTF-8''{quote(photo.filename)}"
    return resp


@photos_bp.post("/photos/thumbs")
@login_required
def thumbs():
    """Várias miniaturas num pedido só, em base64 (o app guarda cada uma no aparelho)."""
    found = photo_service.read_thumbs(_body().get("ids"))
    return jsonify({str(pid): base64.b64encode(data).decode() for pid, data in found.items()})


@photos_bp.post("/photos/favorite")
@login_required
def favorite():
    body = _body()
    return jsonify(photo_service.set_favorite(body.get("ids"), body.get("value", True)))


@photos_bp.post("/photos/move")
@login_required
def move():
    body = _body()
    return jsonify(photo_service.move(body.get("ids"), body.get("folderId")))


@photos_bp.post("/photos/add")
@login_required
def add():
    body = _body()
    return jsonify(photo_service.add_to(body.get("ids"), body.get("nodeId")))


@photos_bp.post("/photos/remove")
@login_required
def remove():
    body = _body()
    return jsonify(photo_service.remove_from(body.get("ids"), body.get("nodeId")))


@photos_bp.post("/photos/trash")
@login_required
def trash():
    return jsonify(photo_service.trash(_body().get("ids")))


@photos_bp.get("/photos/duplicates")
@login_required
def duplicates():
    return jsonify(duplicate_service.groups())


@photos_bp.post("/photos/duplicates/resolve")
@login_required
def resolve_duplicates():
    body = _body()
    return jsonify(duplicate_service.resolve(body.get("keep"), body.get("remove")))


@photos_bp.post("/photos/restore")
@login_required
def restore():
    return jsonify(photo_service.restore(_body().get("ids")))


@photos_bp.post("/trash/empty")
@login_required
def empty_trash():
    return jsonify(photo_service.empty_trash(_body().get("ids")))


@photos_bp.post("/photos/date")
@login_required
def set_date():
    body = _body()
    return jsonify(photo_service.set_date(body.get("ids"), body.get("takenAt")))
