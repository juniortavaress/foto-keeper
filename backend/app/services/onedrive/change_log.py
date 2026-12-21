"""Histórico do que o app mudou no OneDrive, em palavras (a mudança já foi feita quando entra aqui)."""
from datetime import datetime, timezone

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
    db.session.add(PendingChange(action=action, summary=summary, payload=payload,
                                 applied_at=datetime.now(timezone.utc)))


def history(limit: int = 200) -> list[dict]:
    rows = (PendingChange.query.order_by(PendingChange.id.desc()).limit(limit).all())
    return [{"id": r.id, "action": r.action, "summary": r.summary, "createdAt": r.created_at.isoformat()} for r in rows]
