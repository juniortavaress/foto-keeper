"""Histórico do que o app mudou no OneDrive, em palavras (a mudança já foi feita quando entra aqui)."""
from datetime import datetime, timezone

from app.core.extensions import db
from app.models import PendingChange


def record(action: str, summary: str, **payload) -> None:
    db.session.add(PendingChange(action=action, summary=summary, payload=payload,
                                 applied_at=datetime.now(timezone.utc)))


def history(limit: int = 200) -> list[dict]:
    rows = PendingChange.query.order_by(PendingChange.id.desc()).limit(limit).all()
    return [{"id": r.id, "action": r.action, "summary": r.summary, "createdAt": r.created_at.isoformat()} for r in rows]
