"""Hash do conteúdo (quickXorHash, calculado pelo OneDrive): fotos com o mesmo hash e tamanho são o mesmo arquivo."""
from app.models import Photo
from app.services.onedrive import account, graph

BATCH = 20  # máximo de pedidos por $batch no Graph


def hash_of(item: dict) -> str | None:
    return ((item.get("file") or {}).get("hashes") or {}).get("quickXorHash")


def fill_missing(limit: int = BATCH) -> int:
    """Busca o hash das fotos que estão sem ele (as mais novas primeiro). Quem chama faz o commit."""
    photos = (Photo.query.filter(Photo.content_hash.is_(None), Photo.deleted_at.is_(None))
              .order_by(Photo.id.desc()).limit(limit).all())
    filled = 0
    for i in range(0, len(photos), BATCH):
        chunk = {str(p.id): p for p in photos[i:i + BATCH]}
        reqs = [{"id": pid, "method": "GET", "url": f"/me/drive/items/{p.onedrive_item_id}?$select=id,file"}
                for pid, p in chunk.items()]
        for r in graph.call(account.token(), "POST", "/$batch", {"requests": reqs}).get("responses", []):
            found = hash_of(r.get("body") or {}) if r.get("status", 500) < 400 else None
            if found and r.get("id") in chunk:
                chunk[r["id"]].content_hash = found
                filled += 1
    return filled
