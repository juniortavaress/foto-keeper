"""Configuração do gunicorn no Render (lida sozinha da pasta onde ele roda).
Threads: miniaturas e favoritas passam pelo backend e esperam a Microsoft; com 1 worker síncrono
um pedido travava todos os outros (até o /api/me, e a Vercel devolvia 502)."""
import os

bind = f"0.0.0.0:{os.environ.get('PORT', '5000')}"
workers = 1  # plano grátis: 512 MB de memória
threads = 16
timeout = 60
