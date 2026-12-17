# Guia Didático: Transformando o Laravel 13 em API-only e Entendendo o `content-service`

Este documento explica, passo a passo e em linguagem direta para desenvolvedores do time, **como criamos e enxugamos o Laravel 13 para rodar exclusivamente como API**, quais comandos foram executados e **como cada peça do `content-service` funciona na prática**.

---

## Parte 1 — Como transformamos o Laravel em um serviço API-only

Por padrão, o `laravel/laravel` vem preparado para aplicações monolíticas full-stack: ele inclui Blade (views HTML), Vite, Tailwind/CSS, JS no frontend, rotas web com sessão/CSRF e uma tabela padrão de `users`. Em uma arquitetura de microsserviços, isso traz peso e acoplamento desnecessários:

- O frontend vive em `apps/web` (Next.js).
- As contas de usuário vivem no `auth-service` (nunca no banco do `content-service`).
- Este serviço deve responder **apenas JSON** (e `application/problem+json` em erros), além de servir o contrato OpenAPI/Swagger em desenvolvimento.

### Passo 1: Criar o projeto base com Composer

Na raiz do repositório, rodamos:

```bash
mkdir -p services
composer create-project laravel/laravel services/content-service --no-interaction
```

Isso instalou o Laravel `13.x`, gerou o `.env` local (ignorado pelo Git) e criou a estrutura inicial.

### Passo 2: Remover tudo que é de frontend web e usuários

Logo após a instalação, removemos os artefatos de interface web, bundler Node e tabela de usuários padrão:

```bash
rm -rf \
  services/content-service/resources/views \
  services/content-service/resources/css \
  services/content-service/resources/js \
  services/content-service/package.json \
  services/content-service/vite.config.js \
  services/content-service/routes/web.php \
  services/content-service/app/Models/User.php \
  services/content-service/database/factories/UserFactory.php \
  services/content-service/database/migrations/0001_01_01_000000_create_users_table.php \
  services/content-service/tests/Feature/ExampleTest.php \
  services/content-service/tests/Unit/ExampleTest.php \
  services/content-service/database/database.sqlite
```

**Por que cada remoção importa:**
- Sem `package.json`, `vite.config.js`, `resources/css` e `resources/js`, este serviço não precisa de Node.js para rodar nem para buildar.
- Sem `routes/web.php` e `resources/views`, não existe middleware de sessão/CSRF nem renderização de páginas Blade.
- Sem `User.php`, `UserFactory.php` e `create_users_table.php`, garantimos o limite de banco da arquitetura (*Database per Service*): o `content-service` nunca guarda nem lê dados de login.

Também limpamos o [composer.json](../composer.json) removendo `npm install` e `npm run build` do script `setup`, e adicionamos `/database/*.sqlite` no [.gitignore](../.gitignore).

### Passo 3: Configurar `bootstrap/app.php` para rotas `/v1` e erros RFC 7807

No Laravel 13, toda a inicialização de rotas, middlewares e tratamento de exceções fica centralizada em [bootstrap/app.php](../bootstrap/app.php):

1. **Roteamento sem prefixo `/api` extra:**
   ```php
   ->withRouting(
       api: __DIR__.'/../routes/api.php',
       apiPrefix: '',
       commands: __DIR__.'/../routes/console.php',
   )
   ```
   Sem `web:` e com `apiPrefix: ''`, as rotas definidas em [routes/api.php](../routes/api.php) respondem exatamente em `/v1/...` (sem duplicar `/api/v1/...`), mantendo a pilha enxuta sem cookies/CSRF.

2. **Forçar `Accept: application/json` globalmente:**
   O middleware [ForceJsonResponse.php](../app/Http/Middleware/ForceJsonResponse.php) é inserido no início do pipeline (`$middleware->prepend(ForceJsonResponse::class)`). Assim, mesmo se um cliente esquecer o header `Accept: application/json`, o Laravel nunca tenta redirecionar para tela de login nem devolver página HTML de erro.

3. **Respostas de erro padronizadas (`application/problem+json`):**
   Configuramos `$exceptions->shouldRenderJsonWhen(static fn () => true)` e mapeamos exceções para o formato RFC 7807 (`type`, `title`, `status`, `detail` e `errors` opcional):
   - `ValidationException` -> `422 Unprocessable Entity`
   - `ArticleDomainException` -> `422 Unprocessable Entity`
   - `ArticleConflictException` -> `409 Conflict`
   - `ModelNotFoundException` / `NotFoundHttpException` -> `404 Not Found`
   - `HttpExceptionInterface` (`401`, `403`, etc.) -> status correspondente em `application/problem+json`

### Passo 4: Segurança das variáveis de ambiente (`.env.example` e `config/content.php`)

Em [.env.example](../.env.example), nenhuma senha, chave privada ou token literal é gravado: usamos explicitamente `CHANGE_ME` para `APP_KEY`, `DB_USERNAME`, `DB_PASSWORD` e `AUTH_JWT_PUBLIC_KEY`.

O arquivo [config/content.php](../config/content.php) lê essas configurações sem fallbacks inseguros. Se uma variável obrigatória faltar em runtime (por exemplo `AUTH_JWT_PUBLIC_KEY` em rota admin ou `AUTHOR_SERVICE_GRPC_ADDR` no driver gRPC), o serviço falha rápido (*fail-fast*).

---

## Parte 2 — Como o `content-service` funciona por dentro

### Visão geral da arquitetura

```text
Next.js (BFF) / Cliente HTTP
        │
        ├──► Rotas públicas (/v1/health, /v1/articles, /v1/articles/{slug})
        │         └──► ArticleService ──► Tabela `articles` (banco próprio)
        │                               └──► AuthorServiceGateway (lote/unitário)
        │
        └──► Rotas admin (/v1/admin/articles/**)
                  └──► AuthenticateBackofficeJwt (RS256 via $AUTH_JWT_PUBLIC_KEY)
                            └──► ArticleService ──► Tabela `articles`
                                                └──► AuthorServiceGateway (elegibilidade)
```

### Mapa de pastas e responsabilidades

| Arquivo / Pasta | Responsabilidade |
|---|---|
| [routes/api.php](../routes/api.php) | Declara `/docs`, `/docs/openapi.json`, `/v1/health`, `/v1/articles/**` e `/v1/admin/articles/**`. |
| [app/Models/Article.php](../app/Models/Article.php) | Model Eloquent com chave primária UUID (`$incrementing = false`) e estados `draft` / `published`. |
| [2026_12_16_000001_create_articles_table.php](../database/migrations/2026_12_16_000001_create_articles_table.php) | Migration da tabela `articles` (contém apenas `author_id` nullable, sem FK para outro banco). |
| [app/Services/ArticleService.php](../app/Services/ArticleService.php) | Regras de negócio: normalização e unicidade de slug, tempo de leitura, hidratação em lote de autores e validação de autoria. |
| [app/Contracts/AuthorServiceGateway.php](../app/Contracts/AuthorServiceGateway.php) | Interface PHP alinhada ao contrato protobuf [author.proto](../../../proto/author/v1/author.proto). |
| [app/Gateways/StubAuthorServiceGateway.php](../app/Gateways/StubAuthorServiceGateway.php) | Implementação determinística local para desenvolvimento e testes antes da entrega do `author-service`. |
| [app/Gateways/GrpcAuthorServiceGateway.php](../app/Gateways/GrpcAuthorServiceGateway.php) | Adaptador preparado para gRPC real (Etapa 3 da spec) via `AUTHOR_SERVICE_DRIVER=grpc`. |
| [app/Http/Middleware/AuthenticateBackofficeJwt.php](../app/Http/Middleware/AuthenticateBackofficeJwt.php) | Valida JWT RS256 stateless usando `openssl_verify()`, `exp`, `iss`, `aud` e `roles`/`scope`. |
| [app/Http/Controllers/](../app/Http/Controllers) | Controllers finos: `HealthController`, `PublicArticleController`, `AdminArticleController` e `OpenApiController`. |
| [app/Http/Requests/](../app/Http/Requests) | `StoreArticleRequest` e `UpdateArticleRequest` validando payloads de entrada. |
| [app/Http/Resources/ArticleResource.php](../app/Http/Resources/ArticleResource.php) | Serialização uniforme de artigo + bloco `author` hidratado. |
| [app/Console/Commands/SeedContentCommand.php](../app/Console/Commands/SeedContentCommand.php) | Comando `php artisan content:seed` com trava de ambiente e flag `SEED_ENABLED`. |
| [database/seeders/ContentArticlesSeeder.php](../database/seeders/ContentArticlesSeeder.php) | 6 artigos determinísticos (3 publicados + 3 rascunhos) com UUIDs fixos. |

### Regras principais do domínio

1. **Hidratação em lote sem N+1:**
   Ao listar artigos em `GET /v1/articles` ou `GET /v1/admin/articles`, o `ArticleService` coleta os `author_id` únicos da página e faz **uma única chamada** `batchGetPublicAuthors()` (em blocos de até 100 IDs), nunca uma chamada por artigo.
2. **Ciclo de vida de autoria (regra de `spec/spec.md`):**

| Situação | Comportamento no `content-service` |
|---|---|
| Criar rascunho com `author_id = null` | Permitido (`201 Created`). |
| Criar/publicar artigo sem `author_id` | Bloqueado (`422`). |
| Vincular autor `inactive` em artigo novo ou ao publicar rascunho | Bloqueado (`422`). |
| Editar texto de artigo **já publicado** cujo autor foi inativado depois | Permitido (`200 OK`), mantendo o `author_id` histórico. |
| Alterar `author_id` de artigo já publicado para um autor `inactive` | Bloqueado (`422`). |
| Ler artigo publicado cujo autor está `inactive` | Retorna `200 OK` com `author.is_active = false` (o frontend exibe o nome sem link público). |
| Ler rascunho na rota pública `/v1/articles/{slug}` | Retorna `404 Not Found`. |

3. **Autenticação stateless no Backoffice (`/v1/admin/**`):**
   O `AuthenticateBackofficeJwt` lê a chave pública RSA de `$AUTH_JWT_PUBLIC_KEY` (sem acessar o banco do `auth-service`).
   - Sem token, assinatura inválida, token expirado, `iss` ou `aud` inválidos -> `401 Unauthorized`.
   - Token válido sem role `admin`/`editor` e sem scope `backoffice` -> `403 Forbidden`.

4. **Contagem de artigos para o BFF:**
   O endpoint `GET /v1/admin/articles/author-counts?author_ids=...` permite ao Next.js (BFF) exibir quantos artigos cada autor possui sem obrigar o `author-service` a consultar o `content-service` (evitando dependência cíclica).

---

## Parte 3 — Como rodar, explorar no Swagger e testar localmente

### 1. Configurar ambiente local

```bash
cd services/content-service
cp .env.example .env
php artisan key:generate
```

Para desenvolvimento rápido local com SQLite sem precisar subir Postgres ainda, ajuste no seu `.env` local (nunca comitado):

```env
DB_CONNECTION=sqlite
DB_DATABASE=/caminho/absoluto/para/services/content-service/database/local.sqlite
SEED_ENABLED=true
DOCS_ENABLED=true
```

*(Crie o arquivo vazio `touch database/local.sqlite` antes de migrar.)*

### 2. Rodar migrations e seed determinístico

```bash
php artisan migrate
SEED_ENABLED=true php artisan content:seed
```

O comando `content:seed` é idempotente (pode ser executado várias vezes sem duplicar os 6 artigos) e **falha automaticamente** fora de `local`/`development`/`testing` ou se `SEED_ENABLED` não for `true`.

### 3. Subir a API e abrir o Swagger

```bash
php artisan serve --host=127.0.0.1 --port=8001
```

- **Swagger UI interativo:** [http://127.0.0.1:8001/docs](http://127.0.0.1:8001/docs)
- **Especificação OpenAPI 3.0.3 (JSON):** [http://127.0.0.1:8001/docs/openapi.json](http://127.0.0.1:8001/docs/openapi.json)

> Em produção (`APP_ENV=production`), `DOCS_ENABLED` fica desabilitado por padrão e `/docs` retorna `404`.

### 4. Testar endpoints rapidamente via `curl`

Endpoints públicos:

```bash
curl -s http://127.0.0.1:8001/v1/health | jq
curl -s http://127.0.0.1:8001/v1/articles | jq
curl -s http://127.0.0.1:8001/v1/articles/separando-identidade-e-autoria-editorial | jq
```

Endpoints administrativos (usando token emitido pelo `auth-service` na variável `$JWT_TOKEN`):

```bash
curl -s -H "Authorization: Bearer $JWT_TOKEN" \
  http://127.0.0.1:8001/v1/admin/articles | jq
```

### 5. Rodar testes automatizados e verificação de código

```bash
cd services/content-service
./vendor/bin/pint --test
php artisan test
php artisan route:list
```
