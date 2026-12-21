"""Erros que os services levantam e o JSON com que todo erro responde."""
from flask import jsonify
from werkzeug.exceptions import HTTPException

from app.core.storage import StorageError


class ApiError(Exception):
    def __init__(self, message: str, status_code: int = 422):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def register_error_handlers(app):
    @app.errorhandler(ApiError)
    def api_error(err):
        return jsonify(error=err.message), err.status_code

    @app.errorhandler(StorageError)
    def storage_error(_err):
        return jsonify(error="Não foi possível ler ou guardar a foto agora. Tente de novo."), 502

    @app.errorhandler(HTTPException)
    def http_error(err):
        return jsonify(error=err.description), err.code
