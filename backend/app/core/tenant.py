"""Dono dos dados: toda consulta de pastas, fotos, álbuns, histórico e OneDrive vê só as linhas do usuário
logado, e todo registro novo nasce com ele como dono. Fica aqui (e não em cada consulta) para nenhuma
consulta esquecer o filtro."""
from contextvars import ContextVar

from sqlalchemy import event
from sqlalchemy.orm import Session, with_loader_criteria

current_user_id: ContextVar[int | None] = ContextVar("current_user_id", default=None)
_owned: list[type] = []


def owned(cls):
    """Marca o modelo como dado de um usuário (precisa da coluna user_id)."""
    _owned.append(cls)
    return cls


def set_user(user_id: int | None) -> None:
    current_user_id.set(user_id)


@event.listens_for(Session, "do_orm_execute")
def _only_mine(state):
    uid = current_user_id.get()
    # Sem usuário (migrations, scripts no terminal): sem filtro. Os pedidos HTTP sempre têm usuário.
    if uid is None or not (state.is_select or state.is_update or state.is_delete):
        return
    for cls in _owned:
        state.statement = state.statement.options(
            with_loader_criteria(cls, lambda c: c.user_id == uid, include_aliases=True))


@event.listens_for(Session, "before_flush")
def _stamp_owner(session, _ctx, _instances):
    uid = current_user_id.get()
    for obj in list(session.new) + list(session.dirty):
        if type(obj) not in _owned:
            continue
        if uid is None:
            if obj.user_id is None:
                raise RuntimeError(f"{type(obj).__name__} sem dono")
            continue
        if obj.user_id is None:
            obj.user_id = uid
        elif obj.user_id != uid:
            raise PermissionError("registro de outro usuário")
