"""Mudanças feitas no app que ainda precisam chegar ao OneDrive (fila da sincronização)."""
from app.core.extensions import db
from app.models.library import now


class PendingChange(db.Model):
    __tablename__ = "pending_changes"

    id = db.Column(db.Integer, primary_key=True)
    action = db.Column(db.String(40), nullable=False)  # ex.: create_folder, move_file, add_to_album
    payload = db.Column(db.JSON, nullable=False, default=dict)
    summary = db.Column(db.String(300), nullable=False)  # frase para a pessoa ler antes de aplicar
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now)
    applied_at = db.Column(db.DateTime(timezone=True))
