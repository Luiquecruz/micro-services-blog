# auth-service

Login do backoffice e emissão de JWT RS256. Contrato completo em `spec/spec.md` (seção "Auth Service").

## Endpoints

| Método | Rota | Resposta |
|---|---|---|
| `POST` | `/v1/auth/login` | `200` `{access_token, token_type, expires_in}`; `400` JSON malformado; `401` credenciais inválidas; `422` validação |
| `GET` | `/.well-known/jwks.json` | `200` com a chave pública (`Cache-Control: public, max-age=300`) |
| `GET` | `/health` | `200` ou `503` quando o banco não responde |

## Configuração

Copie `.env.example` para `.env` e preencha. Variáveis obrigatórias ausentes, vazias ou `CHANGE_ME` impedem a inicialização. A chave é um PEM RSA de pelo menos 2048 bits (`openssl genrsa -out private.pem 2048`); a pública correspondente vai em `AUTH_JWT_PUBLIC_KEY` do `content-service`.

Opcionais: `AUTH_ACCESS_TOKEN_TTL_SECONDS` (padrão `28800`), `AUTH_LOGIN_MAX_FAILURES` (padrão `5`) e `AUTH_LOGIN_WINDOW_SECONDS` (padrão `900`). Depois de esgotar as falhas da janela, um e-mail recebe `429` com `Retry-After`; o contador fica na memória do processo.

## Comandos

```bash
python -m venv .venv && .venv/bin/pip install -e '.[dev]'
.venv/bin/alembic upgrade head
.venv/bin/python -m app.cli seed          # exige SEED_ENABLED=true e APP_ENV local/development
.venv/bin/uvicorn app.main:create_app --factory --port 8010
TEST_DATABASE_URL=postgresql+psycopg://... .venv/bin/pytest
```

O `pytest` recria o schema do banco apontado por `TEST_DATABASE_URL` (`downgrade base` e `upgrade head`): use um banco descartável.
