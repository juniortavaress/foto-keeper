# photo-keeper

Flask + React (Vite) + Postgres, PWA. Galeria com contas: cada pessoa conecta o próprio OneDrive, que o app espelha em pastas, e organiza em álbuns e coleções.

## Rodar local
```
cd backend && .venv/Scripts/python wsgi.py
cd frontend && npm run dev
```
Primeira vez: `python -m venv backend/.venv`, `pip install -r backend/requirements-dev.txt`, `npm install` em `frontend/`, copiar `backend/.env.example` para `backend/.env`, `CREATE DATABASE fotos` e `flask db upgrade`.

## Testes
```
cd backend && python -m pytest
cd frontend && npm test
```

## Variáveis de ambiente
| Variável | Obrigatória | Função |
|---|---|---|
| `SECRET_KEY` | sim | Assina o cookie da sessão (mínimo 16 caracteres) |
| `DATABASE_URL` | sim | Banco Postgres |
| `ONEDRIVE_ROOT` | não | Pasta do OneDrive espelhada (padrão `Pessoal/Fotos`) |
| `TRUSTED_PROXIES` | não | Proxies na frente (Vercel + Render = 2) |
| `DATA_DIR` | não | Pasta do cache das imagens (padrão `data`) |
| `PHOTO_CACHE_MB` | não | Limite do cache das imagens (padrão 2048) |
| `USE_PROD_DB` | não | `1` usa o banco de produção (`PROD_DATABASE_URL`) |

No Render as variáveis ficam sem o prefixo `PROD_`; a Vercel só repassa `/api`.

## Banco e deploy
Esquema só por migration: `flask db migrate -m "descricao"`, revisar, `flask db upgrade`. Migration nova roda no Supabase antes do deploy do backend.
