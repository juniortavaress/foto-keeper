"""Fotos e em quais álbuns cada uma aparece."""
from app.core.extensions import db
from app.core.tenant import owned
from app.models.library import now


@owned
class Photo(db.Model):
    __tablename__ = "photos"

    id = db.Column(db.Integer, primary_key=True)
    token = db.Column(db.String(32), nullable=False, unique=True)  # nome dos arquivos guardados
    filename = db.Column(db.String(255), nullable=False)  # nome original, como no OneDrive
    size = db.Column(db.BigInteger, nullable=False)
    width = db.Column(db.Integer, nullable=False)
    height = db.Column(db.Integer, nullable=False)
    mime = db.Column(db.String(40), nullable=False)
    taken_at = db.Column(db.DateTime(timezone=True), nullable=False, index=True)
    camera = db.Column(db.String(120))
    duration_ms = db.Column(db.Integer)  # só vídeo: duração; vazio = foto
    date_fixed = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())  # data trocada só no app (arquivo sem EXIF)
    favorite = db.Column(db.Boolean, nullable=False, default=False)
    # Pasta do OneDrive onde o arquivo mora. Vazio = direto na pasta espelhada (raiz).
    folder_id = db.Column(db.Integer, db.ForeignKey("folders.id", ondelete="RESTRICT"), index=True)
    deleted_at = db.Column(db.DateTime(timezone=True), index=True)  # na lixeira desde
    trash_path = db.Column(db.String(500))  # pasta de onde saiu ("2026/Viagem"), recriada ao restaurar
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now)
    content_hash = db.Column(db.String(64))  # quickXorHash do OneDrive: igual (com o mesmo tamanho) = mesmo arquivo
    duplicate_ok = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())  # repetida que a pessoa quis manter
    onedrive_item_id = db.Column(db.String(64), nullable=False)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

    __table_args__ = (db.UniqueConstraint("user_id", "onedrive_item_id", name="photos_user_item_key"),)

    folder = db.relationship("Folder")
    albums = db.relationship("Node", secondary="album_photos", lazy="select", viewonly=True)


class AlbumPhoto(db.Model):
    """Foto dentro de um álbum do app. O dono vem da foto e do álbum (os dois filtrados por usuário)."""

    __tablename__ = "album_photos"

    node_id = db.Column(db.Integer, db.ForeignKey("nodes.id", ondelete="CASCADE"), primary_key=True)
    photo_id = db.Column(db.Integer, db.ForeignKey("photos.id", ondelete="CASCADE"), primary_key=True, index=True)
    added_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now)
