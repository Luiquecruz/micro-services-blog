# ADR-0001: Arquitetura do Frontend Next.js, Fronteira BFF e Mock Isolado

- **Status:** Aceito
- **Data:** 2026-12-16
- **Escopo:** `apps/web` (Blog Público + Backoffice Editorial)
- **Referências:** `spec/spec.md`, `apps/web/next.config.ts`, `apps/web/src/lib/`

## Contexto

O frontend do projeto precisa atender duas experiências distintas sobre os mesmos domínios editoriais definidas em `spec/spec.md`:

1. **Blog Público (`/`):** listagem de publicações, leitura de artigos (`/articles/[slug]`) e perfis públicos de autores ativos (`/authors/[slug]`), ocultando perfis inativos (`404 Not Found`) enquanto preserva a autoria sem link em artigos já publicados.
2. **Backoffice (`/admin`):** autenticação de editores, gestão de autores (`/admin/authors`) e edição/publicação de artigos (`/admin/articles`) respeitando elegibilidade de autoria.

Como os microsserviços (`auth-service`, `author-service` e `content-service`) serão construídos de forma incremental por etapas, o frontend precisa ser desenvolvido, testado de ponta a ponta e validado visualmente sem dependência prévia de banco de dados ou APIs externas, mantendo porém os exatos contratos HTTP que serão integrados depois.

## Decisões

### 1. Stack e Estrutura de Rotas
- Adotado **Next.js 16.5 (App Router)** com **React 19**, **TypeScript** e **Tailwind CSS v4** em `apps/web`, gerenciado com `pnpm`.
- Separação explícita por *route groups*:
  - `src/app/(blog)/`: superfície pública de leitura.
  - `src/app/admin/login/`: ponto de entrada do backoffice.
  - `src/app/admin/(protected)/`: layout protegido no servidor via `getAdminSession()`.
  - `src/app/api/admin/`: Route Handlers atuando como camada BFF (*Backend for Frontend*).

### 2. Desativação de `cacheComponents` em `next.config.ts`
- O template do Next.js 16 habilita `cacheComponents: true` e `partialPrefetching: true` por padrão.
- Optou-se por **desabilitar** essas flags em `apps/web/next.config.ts` e marcar as rotas dinâmicas com `export const dynamic = "force-dynamic"`.
- **Motivo:**
  1. Com `cacheComponents: true`, `notFound()` dentro de limites `<Suspense>` pode responder HTTP `200` com streaming em vez de HTTP `404` na resposta inicial — quebrando o requisito de `GET /authors/{slug}` retornar `404` real para autores inativos (`diego-ferreira`).
  2. O modo `<Activity>` de `cacheComponents` mantém estados montados entre navegações, o que conflita com mutações em tempo real no store em memória durante o ciclo de edição/publicação.

### 3. Fronteira BFF e Padrão de Erros RFC 7807
- O navegador nunca fala diretamente com serviços internos ou armazenamento: páginas Server Components leem de `src/lib/mock-store.ts` e mutações do cliente passam pelos Route Handlers em `src/app/api/admin/**`.
- Todos os erros HTTP retornam `application/problem+json` (RFC 7807) via `problemResponse()` em `src/lib/http.ts` (`400`, `401`, `403`, `404`, `409`, `422`), incluindo mapa opcional `errors` por campo.
- A contagem de artigos por autor no backoffice é agregada no BFF (`articles_count`), evitando dependência cíclica do `author-service` para o `content-service`.

### 4. Store Mocado com Fixtures Determinísticas
- `src/lib/mock-store.ts` mantém um estado em memória compartilhado no processo Node via `globalThis.__mockBlogStore`, inicializado a partir de `src/lib/fixtures.ts` com os 4 UUIDs determinísticos de autores e os 6 artigos (3 publicados, 3 rascunhos) previstos em `spec/spec.md`.
- Regras de domínio como normalização/unicidade de `slug`, limpeza de campos opcionais (`null` em `PATCH`), idempotência de `/activate` e `/deactivate`, bloqueio de publicação de rascunhos com autor inativo e preservação histórica em artigos já publicados estão encapsuladas no store e em `src/lib/validation.ts`.

### 5. Autenticação Mocada *Fail-Fast*
- `src/lib/mock-auth.ts` lê `$MOCK_ADMIN_EMAIL`, `$MOCK_ADMIN_PASSWORD` e `$MOCK_SESSION_SECRET` estritamente de `process.env`, lançando erro imediatamente caso qualquer variável esteja ausente ou vazia.
- Nenhuma credencial é mantida em código ou versionada (`apps/web/.env.example` usa exclusivamente placeholders `CHANGE_ME`, enquanto `.env` e `.env.local` permanecem ignorados no Git).
- Credenciais são comparadas com `crypto.timingSafeEqual` sobre digests SHA-256; a sessão é mantida em cookie `httpOnly` (`sameSite: "lax"`, `secure` condicionado a HTTPS) assinado via HMAC-SHA256.

## Consequências e Migração Futura

- **Positivas:**
  - Fluxo completo de UI, BFF e regras editoriais validado desde a primeira etapa com Playwright E2E em servidor de produção (`next start`).
  - Zero retrabalho nos componentes de UI quando os microsserviços reais entrarem no ar: apenas `src/lib/mock-store.ts` e `src/lib/mock-auth.ts` serão substituídos por clientes HTTP/gRPC server-side.
- **Limitações aceitas nesta etapa:**
  - O estado em memória reinicia ao reiniciar o processo Node.
  - Em implantação multi-instância real, o store em memória não deve ser usado; a camada deverá apontar para `auth-service`, `author-service` e `content-service`.
