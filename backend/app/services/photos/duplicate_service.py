"""Repetidas: fotos que são o mesmo arquivo (hash e tamanho iguais). A pessoa escolhe quais cópias ficam."""
from sqlalchemy import and_, func, not_, tuple_

from app.core.errors import ApiError
from app.core.extensions import db
from app.models import AlbumPhoto, Photo
from app.services.folders import folder_service as folders
from app.services.photos import photo_service


def _alive():
    return and_(Photo.deleted_at.is_(None), Photo.content_hash.isnot(None))


def _copy(p: Photo) -> dict:
    return {**photo_service.card(p), "filename": p.filename, "size": p.size, "folder": folders.path_of(p.folder),
            "albums": sorted(a.name for a in p.albums)}


def _best_first(p: Photo) -> tuple:
    """Sugestão de qual fica: a que está em mais álbuns, a favorita, a de nome mais curto (sem "(1)"), a mais antiga."""
    return -len(p.albums), not p.favorite, len(p.filename), p.id


def groups() -> list[dict]:
    """Grupos ainda não resolvidos, mais novos primeiro. A primeira foto de cada um é a sugestão do que manter."""
    # Grupo em que todas foram marcadas "pode repetir" não aparece; chegando outra cópia, volta
    keys = [tuple(k) for k in db.session.query(Photo.content_hash, Photo.size).filter(_alive())
            .group_by(Photo.content_hash, Photo.size)
            .having(and_(func.count(Photo.id) > 1, not_(func.bool_and(Photo.duplicate_ok)))).all()]
    if not keys:
        return []
    found = {}
    for p in Photo.query.filter(_alive(), tuple_(Photo.content_hash, Photo.size).in_(keys)).all():
        found.setdefault((p.content_hash, p.size), []).append(p)
    ordered = sorted(found.values(), key=lambda g: max(p.taken_at for p in g), reverse=True)
    return [{"photos": [_copy(p) for p in sorted(g, key=_best_first)]} for g in ordered]


def resolve(keep, remove) -> dict:
    """Mantém umas cópias e manda as outras para a lixeira. A que fica herda os álbuns e a favorita das que saem."""
    if not all(isinstance(ids, list) and all(isinstance(i, int) for i in ids) for ids in (keep, remove)) or not keep:
        raise ApiError("Escolha ao menos uma cópia para manter.")
    photos = {p.id: p for p in Photo.query.filter(_alive(), Photo.id.in_([*keep, *remove])).all()}
    first = photos.get(keep[0])
    same = {p.id for p in Photo.query.filter(_alive(), Photo.content_hash == first.content_hash,
                                             Photo.size == first.size)} if first else set()
    # Confere na hora: nunca apagar uma foto que não tenha uma cópia igual ficando
    if set(keep) & set(remove) or set(keep) | set(remove) != same or len(same) < 2:
        raise ApiError("Estas cópias mudaram. Abra a tela de novo.", 409)
    if remove:
        gone = [photos[i] for i in remove]
        first.favorite = first.favorite or any(p.favorite for p in gone)
        kept_in = {a.node_id for a in AlbumPhoto.query.filter(AlbumPhoto.photo_id.in_(keep))}
        for node_id in {a.node_id for a in AlbumPhoto.query.filter(AlbumPhoto.photo_id.in_(remove))} - kept_in:
            db.session.add(AlbumPhoto(node_id=node_id, photo_id=first.id))
    for i in keep:
        photos[i].duplicate_ok = len(keep) > 1
    db.session.commit()
    return photo_service.trash(remove) if remove else {"changed": 0}
