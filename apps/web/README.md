# Web (`apps/web`)

Aplicação Next.js 16 (App Router) que entrega o blog público, o backoffice (`/admin`) e a camada BFF (`/api/admin`).

## Autenticação com o `auth-service`

O login do backoffice (`POST /api/admin/auth/login`) autentica contra o `services/auth-service` (`POST /v1/auth/login`), valida o JWT RS256 emitido pelo serviço (via `/.well-known/jwks.json` ou `AUTH_JWT_PUBLIC_KEY`) e armazena o token em cookie `httpOnly`.

### Variáveis de ambiente

Copie `.env.example` para `.env.local` (ignorado pelo Git) e ajuste conforme o ambiente:

```bash
cp .env.example .env.local
```

Variáveis obrigatórias (validação *fail-fast* no servidor; valores vazios ou `CHANGE_ME` são rejeitados):

- `AUTH_SERVICE_URL`: URL base do `auth-service` (ex.: `http://127.0.0.1:8010`)
- `AUTH_JWT_ISSUER`: issuer esperado no JWT (padrão `auth-service`)
- `AUTH_JWT_AUDIENCE`: audience esperado no JWT (padrão `backoffice`)
- `AUTH_JWKS_URL` *(opcional)*: URL do endpoint JWKS (por padrão `${AUTH_SERVICE_URL}/.well-known/jwks.json`)
- `AUTH_JWT_PUBLIC_KEY` *(opcional, mutuamente exclusivo com `AUTH_JWKS_URL`)*: chave pública RSA PEM SPKI
- `AUTH_SERVICE_TIMEOUT_MS` *(opcional)*: timeout em milissegundos (padrão `5000`)

## Comandos

```bash
pnpm install
pnpm dev
pnpm run lint
pnpm run build
pnpm run test:unit
```

## Testes E2E (Playwright)

Os testes E2E em `e2e/` aceitam dois modos:

1. **Autônomo (padrão):** se `AUTH_SERVICE_URL` não estiver definida, o `playwright.config.ts` sobe um servidor de contrato compatível com o `auth-service` (`e2e/support/fake-auth-server.mjs`) usando `TEST_ADMIN_EMAIL` e `TEST_ADMIN_PASSWORD`:
   ```bash
   TEST_ADMIN_EMAIL="editor@local.test" \
   TEST_ADMIN_PASSWORD="$(openssl rand -hex 16)" \
   pnpm exec playwright test --headed
   ```
2. **Contra o `auth-service` real em execução:** defina `AUTH_SERVICE_URL` apontando para o serviço rodando com o usuário de seed correspondente:
   ```bash
   AUTH_SERVICE_URL="http://127.0.0.1:8010" \
   TEST_ADMIN_EMAIL="<email-do-seed>" \
   TEST_ADMIN_PASSWORD="<senha-do-seed>" \
   pnpm exec playwright test --headed
   ```
