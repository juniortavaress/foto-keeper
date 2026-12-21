"""Anota o que precisa mudar no OneDrive. Ainda não aplica nada: a sincronização lê esta fila depois."""
from app.core.extensions import db
from app.models import Node, PendingChange


def path_of(node: Node | None) -> str:
    """Caminho da pasta no OneDrive, a partir de Fotos (ex.: Fotos/2026/Viagens/Peri)."""
    parts = []
    while node is not None:
        if node.has_folder:
            parts.append(node.name)
        node = node.parent
    return "/".join(["Fotos", *reversed(parts)])


def record(action: str, summary: str, **payload) -> None:
    db.session.add(PendingChange(action=action, summary=summary, payload=payload))


def status() -> dict:
    pending = PendingChange.query.filter(PendingChange.applied_at.is_(None))
    return {"connected": False, "pending": pending.count()}


def list_pending(limit: int = 200) -> list[dict]:
    rows = (PendingChange.query.filter(PendingChange.applied_at.is_(None))
            .order_by(PendingChange.id.desc()).limit(limit).all())
    return [{"id": r.id, "action": r.action, "summary": r.summary, "createdAt": r.created_at.isoformat()} for r in rows]
