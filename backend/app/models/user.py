"""Conta de quem usa o app: cada pessoa vê só as próprias pastas, fotos, álbuns e OneDrive."""
from app.core.extensions import db
from app.models.library import now


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(80), nullable=False)
    email = db.Column(db.String(254), nullable=False, unique=True)  # sempre minúsculo
    password_hash = db.Column(db.String(255), nullable=False)
    # Sobe ao trocar a senha: as sessões abertas em outros aparelhos deixam de valer.
    session_version = db.Column(db.Integer, nullable=False, default=1, server_default="1")
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now)

    def to_dict(self) -> dict:
        return {"id": self.id, "name": self.name, "email": self.email}
