"""Tentativas de login por IP: no máximo 5 senhas erradas por minuto (guardado na memória)."""
import time

WINDOW = 60
MAX_FAILURES = 5
failures: dict[str, list[float]] = {}


def throttled(ip: str) -> bool:
    now = time.time()
    recent = [t for t in failures.get(ip, []) if now - t < WINDOW]
    failures[ip] = recent
    return len(recent) >= MAX_FAILURES


def record_failure(ip: str) -> None:
    failures.setdefault(ip, []).append(time.time())
