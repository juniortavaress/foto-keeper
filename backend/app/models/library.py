"""Pastas (espelho exato dos arquivos do OneDrive) e a organização do app (coleções e álbuns)."""
from datetime import datetime, timezone

from app.core.extensions import db
from app.core.tenant import owned

# collection = só no app, agrupa álbuns e outras coleções (ex.: 2026 > Viagens)
# album      = álbum do app, com fotos de qualquer pasta
KINDS = ("collection", "album")


def now():
    return datetime.now(timezone.utc)


@owned
class Folder(db.Model):
    """Pasta do OneDrive, dentro da pasta espelhada (ONEDRIVE_ROOT). Sem pai = direto na raiz."""

    __tablename__ = "folders"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(255), nullable=False)
    parent_id = db.Column(db.Integer, db.ForeignKey("folders.id", ondelete="RESTRICT"), index=True)
    onedrive_id = db.Column(db.String(64), nullable=False)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now)
    position = db.Column(db.Integer)  # ordem escolhida no app (arrastando); vazio = depois das ordenadas

    parent = db.relationship("Folder", remote_side=[id], backref=db.backref("children", lazy="select"))

    __table_args__ = (db.UniqueConstraint("parent_id", "name", name="folders_parent_name_key"),
                      db.UniqueConstraint("user_id", "onedrive_id", name="folders_user_onedrive_key"))


@owned
class Node(db.Model):
    """Coleção ou álbum do app."""

    __tablename__ = "nodes"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    kind = db.Column(db.String(12), nullable=False)
    parent_id = db.Column(db.Integer, db.ForeignKey("nodes.id", ondelete="RESTRICT"), index=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now)
    position = db.Column(db.Integer)  # ordem escolhida arrastando; vazio = depois das ordenadas
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

    parent = db.relationship("Node", remote_side=[id], backref=db.backref("children", lazy="select"))

    __table_args__ = (
        db.CheckConstraint("kind IN ('collection', 'album')", name="nodes_kind_check"),
        db.UniqueConstraint("parent_id", "name", name="nodes_parent_name_key"),
    )
