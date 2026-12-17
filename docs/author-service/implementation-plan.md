# author-service Implementation Plan

> **For agentic workers:** execute inline, task by task (project rule: no implementer subagents). Steps use checkbox (`- [ ]`) syntax. No commits unless the user asks.

**Goal:** Entregar o `author-service` (Node + Fastify) com domínio de autores, API HTTP admin e pública protegida por JWT RS256, servidor gRPC `author.v1.AuthorService` e seed idempotente.

**Architecture:** TypeScript executado direto pelo Node 26 (type stripping, sem build). Camadas: `domain` (regras puras e validação), `repository` (SQL parametrizado com `pg`), `service` (casos de uso), `http` (Fastify, JWT, `problem+json`) e `grpc` (`@grpc/grpc-js` carregando o `.proto` compartilhado). Um único processo sobe HTTP e gRPC.

**Tech Stack (versões do registro npm em 2026-12-16):** Node 26.13.1, fastify 5.12.10, @grpc/grpc-js 1.14.7, @grpc/proto-loader 0.8.1, jose 6.3.1, pg 8.23.1, zod 4.6.7, node-pg-migrate 9.0.1, typescript 7.0.2 (só `tsc --noEmit`), @types/node 26.6.12, @types/pg 8.23.1. Testes com `node:test` e PostgreSQL real.

**Spec:** `spec/spec.md` (seções "Modelo de dados", "Endpoints HTTP do Author Service", "Contrato gRPC", "Seed", Etapas 1 e 2 e a parte de servidor da Etapa 3). O cliente gRPC no `content-service` (PHP) fica fora deste plano.

## Global Constraints

- Campos: `name` 2-120 (trim); `slug` 2-120, `^[a-z0-9]+(?:-[a-z0-9]+)*$`, minúsculas, único; `bio` até 1000 ou `null`; `avatar_url` até 500, só `https://`, ou `null`; `status` `active`|`inactive` (padrão `active`).
- Sem `DELETE`. `activate` e `deactivate` idempotentes (`200`), sem alterar `updated_at` quando nada muda.
- Listagem: `page >= 1` (padrão 1), `page_size` 1-100 (padrão 20), ordem `name ASC, id ASC`, busca case-insensitive em `name` e `slug`.
- Erros HTTP em `application/problem+json` (`type`, `title`, `status`, `detail`, `errors` por campo): 400 query/UUID/JSON inválidos, 401, 403, 404, 409 slug duplicado, 422 validação e `PATCH` com `id`/`status`.
- JWT: RS256 apenas; `iss` e `aud` validados; `403` sem `roles` com `admin`/`editor` e sem `scope` com `backoffice` (mesma regra do `content-service`).
- gRPC: `INVALID_ARGUMENT` para id vazio/não UUID e para lote vazio ou acima de 100; `NOT_FOUND` nos RPCs unitários; lote omite ids inexistentes e inclui inativos com `is_active=false`.
- Variáveis obrigatórias ausentes, vazias ou `CHANGE_ME` encerram a inicialização. Nenhum segredo em código, testes versionados ou `.env.example`.
- Sintaxe apenas "apagável" (sem `enum`, sem parameter properties), porque o Node só remove tipos.

## Decisões minhas (não pedidas pelo usuário)

- `slug` é obrigatório no `POST` (a tabela do spec o marca como obrigatório).
- `POST` e `PATCH` rejeitam com `422` qualquer chave fora de `name`, `slug`, `bio`, `avatar_url` (inclusive `id` e `status`); no `PATCH`, `name` e `slug` não aceitam `null`.
- `slug` inválido em `GET /v1/authors/{slug}` responde `404`, não `400`.
- gRPC autenticado por token em metadata (`authorization: Bearer <token>`, `GRPC_AUTH_TOKEN`), exigido quando `APP_ENV` não é `local`/`development`; mTLS fica fora.
- Verificação do JWT por `AUTH_JWT_PUBLIC_KEY` (PEM) ou `AUTH_JWKS_URL`; exatamente uma das duas.
- Portas padrão: HTTP `8020`, gRPC `50051` (a porta que o `.env.example` do `content-service` já usa).

## Review Focus

1. `PATCH` com `{"bio": null}` limpa o campo e `{}` não altera nada nem `updated_at` — Task 4.
2. `page_size=0`, `page=abc` e UUID malformado devem dar 400, não 500 — Task 4.
3. Busca com `%` e `_` não pode virar curinga — Task 3.
4. Dois `POST` simultâneos com o mesmo slug (variando maiúsculas): um `201` e um `409`, nunca `500` — Task 4.
5. Lote gRPC com ids repetidos e inexistentes: sem duplicar nem falhar o lote inteiro — Task 6.

## File Structure

```
services/author-service/
  package.json  tsconfig.json  .env.example  .gitignore  README.md
  migrations/1_create_authors_table.sql
  scripts/prepare-test-db.ts       recria o schema de teste e roda as migrations
  src/config.ts                    loadConfig
  src/domain/author.ts             tipos, normalização e schemas zod
  src/domain/errors.ts             DomainValidationError, SlugConflictError, AuthorNotFoundError
  src/repository/author-repository.ts
  src/service/author-service.ts
  src/http/problem.ts  src/http/jwt.ts  src/http/app.ts
  src/grpc/server.ts
  src/seed.ts  src/main.ts
  tests/*.test.ts
```

---

### Task 1: Scaffold, configuração e migration

**Files:** Create `package.json`, `tsconfig.json`, `.gitignore`, `.env.example`, `migrations/1_create_authors_table.sql`, `scripts/prepare-test-db.ts`, `src/config.ts`; Test `tests/config.test.ts`, `tests/migration.test.ts`.

**Interfaces:** Produces `loadConfig(env: NodeJS.ProcessEnv): Config`; `class ConfigError extends Error`; `Config` com `databaseUrl`, `appEnv`, `httpPort`, `grpcAddress`, `jwt: { issuer; audience; publicKeyPem?; jwksUrl? }`, `grpcAuthToken?`, `protoPath`.

- [ ] **Step 1:** Testes: variável obrigatória ausente/vazia/`CHANGE_ME` lança `ConfigError` (parametrizado em `DATABASE_URL`, `APP_ENV`, `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE`); sem `AUTH_JWT_PUBLIC_KEY` nem `AUTH_JWKS_URL` lança; com as duas lança; `APP_ENV=production` sem `GRPC_AUTH_TOKEN` lança; padrões `8020` e `0.0.0.0:50051`. Migration: `slug` duplicado com caixa diferente viola a unicidade; `status` inválido viola o CHECK; `slug` com maiúsculas viola o CHECK.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar `loadConfig`; migration com `id uuid pk`, `name`, `slug`, `bio`, `avatar_url`, `status` com CHECK, `created_at`/`updated_at timestamptz`, `CHECK (slug = lower(slug))`, índice único em `slug` e índice em `lower(name)`.
- [ ] **Step 4:** `npm test` → PASS.

### Task 2: Domínio (normalização e validação)

**Files:** Create `src/domain/author.ts`, `src/domain/errors.ts`; Test `tests/domain.test.ts`.

**Interfaces:** Produces `type AuthorStatus = 'active' | 'inactive'`; `interface Author`; `parseCreateInput(input: unknown): CreateAuthorInput`; `parsePatchInput(input: unknown): AuthorPatch`; `normalizeSlug(value: string): string`; `toAdminAuthor(author): AdminAuthorJson`; `toPublicAuthor(author): PublicAuthorJson`. Erros de validação lançam `DomainValidationError(fields: Record<string, string[]>)`.

- [ ] **Step 1:** Testes com os limites do spec: name 1 e 121 caracteres inválidos, 2 e 120 válidos; slug `Ana-Silva ` normaliza para `ana-silva`, `ana--silva`/`-ana`/`a` inválidos; bio de 1001 inválida, `"  "` vira `null`; `avatar_url` `http://x`, `javascript:alert(1)` e 501 caracteres inválidos; `PATCH` com `status` e com `id` rejeitados com o campo no erro; `{}` aceito; `toPublicAuthor` não expõe `status` nem timestamps.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar com zod. **Step 4:** PASS.

### Task 3: Repositório

**Files:** Create `src/repository/author-repository.ts`; Test `tests/repository.test.ts`.

**Interfaces:** Consumes `Author`, `AuthorPatch`. Produces `class AuthorRepository(pool: Pool)` com `create(input): Promise<Author>` (levanta `SlugConflictError`), `findById(id): Promise<Author | null>`, `findBySlug(slug)`, `findManyByIds(ids: string[]): Promise<Author[]>`, `list(filter: { query?; status?; page; pageSize }): Promise<{ items: Author[]; total: number }>`, `update(id, patch): Promise<Author | null>`, `setStatus(id, status): Promise<Author | null>`.

- [ ] **Step 1:** Testes: criar e ler; slug duplicado com caixa diferente lança `SlugConflictError`; `update` com `bio: null` limpa e `{}` não muda `updated_at`; `setStatus` repetido não muda `updated_at`; `list` ordena por `name, id`, filtra status, pagina e devolve `total`; busca por `%` e `_` literais não casa tudo; `findManyByIds` ignora inexistentes.
- [ ] **Step 2:** FAIL. **Step 3:** SQL parametrizado; escapar `\`, `%` e `_` no `ILIKE`; `updated_at` só muda quando houver alteração real. **Step 4:** PASS.

### Task 4: API HTTP admin e pública

**Files:** Create `src/service/author-service.ts`, `src/http/problem.ts`, `src/http/jwt.ts`, `src/http/app.ts`; Test `tests/http-admin.test.ts`, `tests/http-public.test.ts`, `tests/http-auth.test.ts`.

**Interfaces:** Produces `class AuthorService(repository)` (`create`, `get`, `list`, `patch`, `activate`, `deactivate`, `getPublicBySlug`, lançando `AuthorNotFoundError`); `createTokenVerifier(config.jwt): Promise<(token: string) => Promise<JWTPayload>>`; `buildApp(deps: { service: AuthorService; verifyToken; logger? }): FastifyInstance`.

- [ ] **Step 1:** Testes via `app.inject` com tokens assinados por uma chave RSA gerada no teste: sem token, token expirado, `iss`/`aud` errados, assinatura de outra chave e `alg` `HS256` → 401; token válido sem `roles`/`scope` → 403; `POST` válido → 201 com `status=active`; slug duplicado em caixa diferente → 409; dois `POST` concorrentes com o mesmo slug → um 201 e um 409; `GET` por id inexistente 404, UUID malformado 400; `PATCH` com `bio:null` limpa, com `status` 422, com chave desconhecida 422, `{}` mantém `updated_at`; `activate`/`deactivate` duas vezes → 200 e mesmo `updated_at`; listagem com `page_size=0`, `page=abc` e `status=x` → 400; JSON malformado 400; `GET /v1/authors/{slug}` 200 com campos públicos, 404 para inativo e inexistente; resposta de erro com `content-type: application/problem+json`; 500 não vaza a mensagem interna e é logado.
- [ ] **Step 2:** FAIL. **Step 3:** `setErrorHandler` e `setNotFoundHandler` produzindo `problem+json`; JWT em `onRequest` do escopo `/v1/admin`; `jose.jwtVerify` com `algorithms: ['RS256']`. **Step 4:** PASS.

### Task 5: Seed

**Files:** Create `src/seed.ts`; Test `tests/seed.test.ts`.

**Interfaces:** Produces `runSeed(env, pool): Promise<{ inserted: number }>`; fixtures com os 4 UUIDs `11111111-1111-4111-8111-111111111101` a `...104` do spec.

- [ ] **Step 1:** Testes: bloqueado sem `SEED_ENABLED=true` e com `APP_ENV` fora de `local`/`development`; cria 4 autores com os dados do spec (Diego `inactive`, Bruno com `bio`/`avatar_url` nulos); segunda execução insere 0 e não altera `updated_at`; não sobrescreve edição feita em um autor existente.
- [ ] **Step 2:** FAIL. **Step 3:** `INSERT ... ON CONFLICT (id) DO NOTHING`. **Step 4:** PASS.

### Task 6: Servidor gRPC e `main`

**Files:** Create `src/grpc/server.ts`, `src/main.ts`; Test `tests/grpc.test.ts`.

**Interfaces:** Consumes `AuthorRepository`, `Config`. Produces `createGrpcServer(deps: { repository; protoPath; authToken?: string }): grpc.Server`; `main()` sobe HTTP e gRPC e encerra ambos em `SIGTERM`.

- [ ] **Step 1:** Testes com cliente real do `grpc-js` em porta efêmera: `GetAuthorForPublication` ativo → `eligible_for_publication=true`, inativo → `false`, inexistente → `NOT_FOUND`, id vazio e não UUID → `INVALID_ARGUMENT`; `GetPublicAuthor` de inativo → `OK` com `is_active=false` e `bio`/`avatar_url` vazios quando nulos; lote com ids repetidos e inexistentes devolve só os existentes, sem duplicar; lote vazio e com 101 ids → `INVALID_ARGUMENT`; com `authToken` configurado, chamada sem metadata ou com token errado → `UNAUTHENTICATED`.
- [ ] **Step 2:** FAIL. **Step 3:** `protoLoader.loadSync(protoPath, { keepCase: true, longs: String, enums: String, defaults: true, oneofs: true })`; comparação do token com `crypto.timingSafeEqual`. **Step 4:** PASS.

### Task 7: Verificação real e documentação

**Files:** Create `README.md`; Modify `spec/spec.md`.

- [ ] **Step 1:** Subir o processo real (`node src/main.ts`) contra um banco novo, rodar migration e seed pelo CLI, chamar os endpoints com `curl` usando um JWT emitido pelo `auth-service` real (com a chave pública correspondente), e chamar o gRPC com um cliente `grpc-js` externo ao teste.
- [ ] **Step 2:** `npm run typecheck` e `npm test` sem falhas.
- [ ] **Step 3:** Registrar no spec o que foi verificado e o que não foi.

---

## Self-Review

- Cobertura do spec: modelo, validações, ciclo de vida, endpoints admin e público, erros, JWT, gRPC, seed e fixtures estão mapeados a tasks. Fora deste plano: cliente gRPC no `content-service`, `GET /v1/authors/{slug}/articles` e contagem de artigos (pós-MVP).
- Tipos usados entre tasks: `Author`, `AuthorPatch`, `AuthorRepository`, `AuthorService`, `Config` e `buildApp` aparecem com a mesma assinatura em todas as tasks.
