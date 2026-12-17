# Content Service (`content-service`)

Microsserviço **Laravel 13 API-only** responsável pela gestão, publicação e leitura de artigos do `micro-services-blog`.

## Documentação e Contratos

- **Guia didático passo a passo (PT-BR):** [docs/LARAVEL_API_ONLY_GUIDE.md](docs/LARAVEL_API_ONLY_GUIDE.md) — explica como o Laravel foi enxugado para API-only, os comandos executados e o funcionamento interno de cada camada.
- **Especificação OpenAPI 3.0.3:** [docs/openapi.json](docs/openapi.json)
- **Swagger UI local:** `GET /docs` (ex.: `http://127.0.0.1:8001/docs`, controlado por `DOCS_ENABLED`)
- **Contrato gRPC de autores:** [../../proto/author/v1/author.proto](../../proto/author/v1/author.proto)

## Principais Endpoints

- `GET /v1/health` — status da API e conectividade com o banco
- `GET /v1/articles` — listagem paginada de artigos publicados (com hidratação de autores em lote)
- `GET /v1/articles/{slug}` — detalhe de artigo publicado
- `GET|POST /v1/admin/articles` — listagem e criação administrativa (requer JWT RS256)
- `GET|PATCH /v1/admin/articles/{id}` — leitura e edição administrativa (requer JWT RS256)
- `POST /v1/admin/articles/{id}/publish` — publicação validando elegibilidade do autor (requer JWT RS256)
- `GET /v1/admin/articles/author-counts` — contagem por `author_id` para agregação no BFF

## Comandos Rápidos

```bash
cd services/content-service
cp .env.example .env
php artisan key:generate
php artisan migrate
SEED_ENABLED=true php artisan content:seed
php artisan serve --host=127.0.0.1 --port=8001
```

## Testes e Estilo

```bash
cd services/content-service
./vendor/bin/pint --test
php artisan test
php artisan route:list
```
