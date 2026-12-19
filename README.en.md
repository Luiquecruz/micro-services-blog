# Micro Services Blog v0.1

[Leia em português](README.md) · English version of the project README. The specification ([`spec/spec.md`](spec/spec.md)) and some guides are in Portuguese only.

[![Status](https://img.shields.io/badge/status-auth_and_author_ready-blue)](#current-state)
[![Next.js](https://img.shields.io/badge/Next.js-16.5-000000?logo=nextdotjs&logoColor=white)](docs/adr/0001-frontend-nextjs-bff-and-mock-boundary.md)
[![Laravel](https://img.shields.io/badge/Laravel-13-FF2D20?logo=laravel&logoColor=white)](services/content-service/README.md)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.168-009688?logo=fastapi&logoColor=white)](services/auth-service/README.md)
[![Node.js](https://img.shields.io/badge/Node.js-26-5FA04E?logo=nodedotjs&logoColor=white)](services/author-service/README.md)
[![gRPC](https://img.shields.io/badge/gRPC-author.v1-244C5A?logo=grpc&logoColor=white)](proto/author/v1/author.proto)
[![Course](https://img.shields.io/badge/course-PT--BR_%7C_EN-orange)](docs/learning/README.md)

An editorial blog split into microservices, made to learn how services separate, authenticate and talk to each other. Whoever enters the backoffice is a **user** (authentication service); whoever signs an article is an **author** (author service); articles live in another service, which stores only the `author_id`. Each service has its own database and stack, and what binds them are contracts: an RS256 JWT and a `.proto` file.

To learn the reasoning (requirements, architecture and decisions, stage by stage), follow the [course](docs/learning/README.md), in Portuguese and English. The full specification is in [`spec/spec.md`](spec/spec.md) (Portuguese).

## Current state

| Service | Stack | State |
|---|---|---|
| [`apps/web`](apps/web) | Next.js 16, React 19, TypeScript, Tailwind 4 | Backoffice login uses the real `auth-service` (RS256 JWT validated by JWKS or public key). Articles and authors are still **mocked** in memory ([ADR-0001](docs/adr/0001-frontend-nextjs-bff-and-mock-boundary.md)); the BFF does not yet call the `author-service` or the `content-service` |
| [`services/auth-service`](services/auth-service) | FastAPI, SQLAlchemy 2, PostgreSQL | Ready: login, RS256 JWT, JWKS, health and admin seed |
| [`services/author-service`](services/author-service) | Node 26, Fastify 5, `@grpc/grpc-js`, PostgreSQL | Ready: admin and public API, gRPC server and seed |
| [`services/content-service`](services/content-service) | Laravel 13, PHP 8.3, PostgreSQL | Ready with tests and seed. The gRPC client for the `author-service` is implemented and was proven against the real server (`grpc` driver), but the default driver is still the stub. Step by step in [`GUIA-GRPC-PHP.md`](GUIA-GRPC-PHP.md) (Portuguese). `composer.lock` requires PHP 8.4 or higher, although `composer.json` declares `^8.3` |

What was measured: the `auth-service` has 82 tests (`pytest`) and the `author-service` has 77 (`node:test`), all against a real PostgreSQL and passing. Both were also run as real processes: the token issued by the `auth-service` was accepted by the `author-service` in both validation modes (public key and JWKS), and a gRPC client outside the tests queried the server.

The `content-service` gRPC client has 10 new tests (the service suite passes with 21) and was called against the real `author-service` in a manual run; publishing an article end to end over HTTP with both real services was not run. What was **not** verified: `apps/web` against the real services, running in containers and the `403` with a real token. Details are in [`spec/spec.md`](spec/spec.md), in the "Estado da implementação" sections. There is no CI configured in this repository.

## How it works

```mermaid
flowchart LR
    Browser["Browser"]
    subgraph Web["apps/web (Next.js)"]
        Pages["Pages"]
        BFF["BFF /api/admin"]
    end
    Auth["auth-service<br/>FastAPI"]
    Author["author-service<br/>Node + Fastify"]
    Content["content-service<br/>Laravel"]
    DBAuth[("PostgreSQL<br/>users")]
    DBAuthor[("PostgreSQL<br/>authors")]
    DBContent[("PostgreSQL<br/>articles")]

    Browser --> Pages
    Browser --> BFF
    BFF -- "login" --> Auth
    BFF -- "HTTP + Bearer JWT" --> Author
    BFF -- "HTTP + Bearer JWT" --> Content
    Content -- "gRPC + service token" --> Author
    Auth --- DBAuth
    Author --- DBAuthor
    Content --- DBContent
    Auth -. "JWKS (public key)" .-> Author
    Auth -. "public key" .-> Content
```

The dashed arrows are only the public key: services validate the token without calling the `auth-service` on each request. In the current state, the BFF already uses the real `auth-service` for login, but articles and authors still come from mocked data; connecting the BFF to the `author-service` and the `content-service` is Stage 4 of the spec.

### Flow 1: login and backoffice access

```mermaid
sequenceDiagram
    actor Editor
    participant BFF as BFF (Next.js)
    participant Auth as auth-service
    participant Author as author-service

    Editor->>BFF: email and password
    BFF->>Auth: POST /v1/auth/login
    alt valid credentials
        Auth-->>BFF: 200 RS256 JWT (8h)
        BFF-->>Editor: httpOnly cookie with the token
    else wrong password, unknown email or inactive user
        Auth-->>BFF: 401 (same message in all three cases)
    else 5 failures in 15 min for the email
        Auth-->>BFF: 429 + Retry-After
    end
    Editor->>BFF: opens /admin/authors
    BFF->>Author: GET /v1/admin/authors + Bearer JWT
    Author->>Author: validates signature, iss, aud, exp and roles
    Author-->>BFF: 200 list of authors
```

### Flow 2: publishing an article

```mermaid
sequenceDiagram
    actor Editor
    participant Content as content-service
    participant Author as author-service

    Editor->>Content: publish article
    Content->>Author: gRPC GetAuthorForPublication(author_id)
    alt active author
        Author-->>Content: eligible_for_publication = true
        Content-->>Editor: 200 article published
    else inactive author
        Author-->>Content: eligible_for_publication = false
        Content-->>Editor: 422 domain rule
    else unknown author (NOT_FOUND)
        Author-->>Content: status NOT_FOUND
        Content-->>Editor: 422 author not found
    else author-service unavailable
        Content-->>Editor: 503 problem+json
    end
```

Flow 2 is implemented and tested in parts: the PHP gateway was called against the real `author-service`, and the `422` and `503` responses have tests. Publishing end to end over HTTP with both real services was not run.

- **The BFF is the only client of the services.** The browser never calls a service directly.
- **Each service owns its database.** The `content-service` stores only `author_id` and asks the `author-service` over gRPC. The `author-service` never queries the `content-service`; if the backoffice wants to count articles per author, the BFF joins the two answers.
- **Authentication without querying another service's database.** The `auth-service` signs the token with the private key. Other services only need the public key, which is why the signature is asymmetric (RS256).
- **User and author are different things.** There is no link between `user_id` and `author_id`.

### JWT contract

| Claim | Value |
|---|---|
| `alg` / `kid` | `RS256` / SHA-256 of the public key, equal to the JWKS `kid` |
| `iss` | `auth-service` |
| `aud` | `backoffice` |
| `sub` | user UUID |
| `roles` | `["admin"]` or `["editor"]` |
| `scope` | `backoffice` |
| `exp` | issue time + 28800 s by default (`AUTH_ACCESS_TOKEN_TTL_SECONDS`) |

Backoffice access goes to whoever has `admin` or `editor` in `roles`, or `backoffice` in `scope`. The rule is the same in the `content-service` and the `author-service`.

## Course: learn how it was built

One lesson per project stage, in Portuguese and English, to understand the reasoning (requirements, architecture and decisions) and not only the code. Each lesson covers the problem, decisions with reasons, what went wrong, what was verified and what was not, and exercises. Full index in [`docs/learning/`](docs/learning/README.md).

| # | Lesson | Core question | PT | EN |
|---|---|---|---|---|
| 1 | From problem to requirements | What is a requirement and what is a decision? | [ler](docs/learning/pt-BR/01-requisitos.md) | [read](docs/learning/en/01-requirements.md) |
| 2 | Architecture and boundaries | Who owns each piece of data and which way do the arrows point? | [ler](docs/learning/pt-BR/02-arquitetura.md) | [read](docs/learning/en/02-architecture.md) |
| 3 | The `auth-service` | How do you build a secure login? | [ler](docs/learning/pt-BR/03-auth-service.md) | [read](docs/learning/en/03-auth-service.md) |
| 4 | The `author-service` | How do business rules become code layers? | [ler](docs/learning/pt-BR/04-author-service.md) | [read](docs/learning/en/04-author-service.md) |
| 5 | gRPC and PHP client | How is a network failure translated for the system? | [ler](docs/learning/pt-BR/05-grpc-e-cliente-php.md) | [read](docs/learning/en/05-grpc-and-php-client.md) |
| 6 | Frontend and BFF | Why build against a mock? | [ler](docs/learning/pt-BR/06-web-bff.md) | [read](docs/learning/en/06-web-bff.md) |
| 7 | Verification and next steps | How do you know it works? | [ler](docs/learning/pt-BR/07-verificacao-e-proximos-passos.md) | [read](docs/learning/en/07-verification-and-next-steps.md) |

State: all 7 lessons are written. Lesson 6 relies on a partial reading of `apps/web` and says so at the top.

## Getting started

Requirements: Node 24 or higher (`engines` of the `author-service`) and Python 3.12 or higher (`requires-python` of the `auth-service`), but I only tested with Node 26 and Python 3.14. For the `content-service`, PHP 8.4 or higher (see the note above) with Composer. And one PostgreSQL per service. There is no Docker Compose in this repository yet; for a disposable local database:

```sh
docker run -d --name blog-postgres -e POSTGRES_USER=<user> -e POSTGRES_PASSWORD=<local-password> \
  -p 127.0.0.1:5433:5432 postgres:17-alpine
# create one database per service: auth_service, author_service and content_service
```

**auth-service** (port 8010):

```sh
cd services/auth-service
python -m venv .venv && .venv/bin/pip install -e '.[dev]'
openssl genrsa -out /path/outside/the/repo/private.pem 2048     # the key never goes into git
export DATABASE_URL=... AUTH_JWT_PRIVATE_KEY="$(cat /path/outside/the/repo/private.pem)" \
       AUTH_JWT_ISSUER=auth-service AUTH_JWT_AUDIENCE=backoffice APP_ENV=local
.venv/bin/alembic upgrade head
SEED_ENABLED=true SEED_ADMIN_EMAIL=<email> SEED_ADMIN_PASSWORD=<password> .venv/bin/python -m app.cli seed
.venv/bin/uvicorn app.main:create_app --factory --port 8010
```

**author-service** (HTTP 8020, gRPC 50051):

```sh
cd services/author-service
npm install
export DATABASE_URL=... APP_ENV=local AUTH_JWT_ISSUER=auth-service AUTH_JWT_AUDIENCE=backoffice \
       AUTH_JWKS_URL=http://127.0.0.1:8010/.well-known/jwks.json
npm run migrate
SEED_ENABLED=true npm run seed
npm start
```

**content-service** and **apps/web**: follow the [content-service README](services/content-service/README.md) and the [web README](apps/web/README.md). I did not run those two steps when writing this README.

Logging in and calling the `author-service` with the token received:

```sh
TOKEN=$(curl -s -X POST http://127.0.0.1:8010/v1/auth/login -H 'content-type: application/json' \
  -d '{"email":"<email>","password":"<password>"}' | python3 -c 'import json,sys;print(json.load(sys.stdin)["access_token"])')
curl -s http://127.0.0.1:8020/v1/admin/authors -H "authorization: Bearer $TOKEN"
```

## Tests

```sh
# auth-service: pytest recreates the schema of TEST_DATABASE_URL
cd services/auth-service && TEST_DATABASE_URL=postgresql+psycopg://... .venv/bin/pytest

# author-service: only accepts databases whose name contains "test"
cd services/author-service && TEST_DATABASE_URL=postgresql://... npm test && npm run typecheck

# content-service (see GUIA-GRPC-PHP.md for a Docker image with the grpc extension)
cd services/content-service && php artisan test
```

## Layout

| Path | Contents |
|---|---|
| `spec/spec.md` | specification: business rules, endpoints, contracts and the state of each stage (Portuguese) |
| `docs/adr/` | frontend architecture decisions |
| `docs/auth-service/`, `docs/author-service/` | implementation plans, with tasks and acceptance criteria |
| `docs/learning/` | course in Portuguese and English: requirements, architecture and decisions, one lesson per stage |
| `docs/guia-de-leitura.md` | reading path through the service code (Portuguese) |
| `GUIA-GRPC-PHP.md` | step-by-step PHP gRPC client (Portuguese) |
| `proto/author/v1/author.proto` | gRPC contract between `content-service` and `author-service` |
| `apps/web/` | public blog and backoffice (Next.js) |
| `services/*/` | the three services, each with README, migrations, seed and tests |

## Limitations

- Login limits attempts per email (5 failures in 15 minutes), but the counter lives in process memory. There is no refresh token or server-side logout: a token stays valid until `exp`.
- The `author-service` gRPC uses a service token in metadata; mTLS was not implemented, and the PHP client's channel has no TLS.
- There is a single signing key. The JWKS already uses `kid` and a key list, but rotation was not implemented.
- `GET /v1/authors/{slug}/articles` and the article count per author (post-MVP) do not exist.
- The test database and environment files are left to whoever runs it; there is no Compose or CI.
