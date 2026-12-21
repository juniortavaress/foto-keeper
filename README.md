# foto-keeper

Flask + React (Vite) + Postgres, PWA. Galeria pessoal que espelha as pastas e os álbuns do OneDrive.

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
| `SECRET_KEY` | sim | Assina a sessão |
| `DATABASE_URL` | sim | Banco Postgres |
| `APP_PASSWORD` | sim | Senha para entrar no app |
| `ONEDRIVE_ROOT` | não | Pasta do OneDrive espelhada (padrão `Pessoal/Fotos`) |
| `TRUSTED_PROXIES` | não | Proxies na frente (Vercel + Render = 2) |
| `DATA_DIR` | não | Pasta das fotos locais (padrão `data`) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SUPABASE_BUCKET` | em produção | Storage das fotos |
| `USE_PROD_DB` | não | `1` usa o banco e o Storage de produção (`PROD_*`) |

No Render as variáveis ficam sem o prefixo `PROD_`; a Vercel só repassa `/api`.

## Banco e deploy
Esquema só por migration: `flask db migrate -m "descricao"`, revisar, `flask db upgrade`. Migration nova roda no Supabase antes do deploy do backend.
