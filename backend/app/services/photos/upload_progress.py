"""Andamento de operações demoradas (envio de foto, apagar pasta), em memória, para a tela mostrar o %."""
import threading
import time

from app.core.tenant import current_user_id

_lock = threading.Lock()
_steps: dict[str, tuple[int, float, str]] = {}  # id -> (porcentagem, quando mudou, etapa)
MAX_AGE = 3600  # envio abandonado some depois de 1 h


def _key(op_id: str) -> str:
    # O id vem da tela: com o usuário junto, ninguém lê o andamento de outra pessoa.
    return f"{current_user_id.get()}:{op_id}"


def set(upload_id: str | None, pct: float, step: str = "") -> None:
    if not upload_id:
        return
    now = time.time()
    with _lock:
        _steps[_key(upload_id)] = (max(0, min(100, int(pct))), now, step)
        for key in [k for k, (_, at, _s) in _steps.items() if now - at > MAX_AGE]:
            del _steps[key]


def get(upload_id: str) -> int:
    with _lock:
        return _steps.get(_key(upload_id), (0, 0, ""))[0]


def get_step(op_id: str) -> dict:
    with _lock:
        pct, _, step = _steps.get(_key(op_id), (0, 0, ""))
    return {"pct": pct, "step": step}
