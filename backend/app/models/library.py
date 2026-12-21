"""Coleções e álbuns: a árvore que espelha as pastas e os álbuns do OneDrive."""
from datetime import datetime, timezone

from app.core.extensions import db

# collection = pasta que guarda álbuns e outras coleções
# album      = pasta + álbum de fotos no OneDrive (mover para cá muda o arquivo de pasta)
# virtual    = só álbum de fotos, sem pasta (junta fotos de vários lugares, ex.: Comidas)
KINDS = ("collection", "album", "virtual")


def now():
    return datetime.now(timezone.utc)


class Node(db.Model):
    __tablename__ = "nodes"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    kind = db.Column(db.String(12), nullable=False)
    parent_id = db.Column(db.Integer, db.ForeignKey("nodes.id", ondelete="RESTRICT"), index=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now)
    # Ids no OneDrive, preenchidos quando a sincronização existir.
    onedrive_folder_id = db.Column(db.String(64))
    onedrive_album_id = db.Column(db.String(64))

    parent = db.relationship("Node", remote_side=[id], backref=db.backref("children", lazy="select"))

    __table_args__ = (
        db.CheckConstraint("kind IN ('collection', 'album', 'virtual')", name="nodes_kind_check"),
        db.UniqueConstraint("parent_id", "name", name="nodes_parent_name_key"),
    )

    @property
    def has_folder(self) -> bool:
        return self.kind in ("collection", "album")
