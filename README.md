# Micro Services Blog v0.1

[![Status](https://img.shields.io/badge/status-auth_e_author_prontos-blue)](#estado-atual)
[![Next.js](https://img.shields.io/badge/Next.js-16.5-000000?logo=nextdotjs&logoColor=white)](docs/adr/0001-frontend-nextjs-bff-and-mock-boundary.md)
[![Laravel](https://img.shields.io/badge/Laravel-13-FF2D20?logo=laravel&logoColor=white)](services/content-service/README.md)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.168-009688?logo=fastapi&logoColor=white)](services/auth-service/README.md)
[![Node.js](https://img.shields.io/badge/Node.js-26-5FA04E?logo=nodedotjs&logoColor=white)](services/author-service/README.md)
[![Fastify](https://img.shields.io/badge/Fastify-5.12-000000?logo=fastify&logoColor=white)](services/author-service/README.md)
[![gRPC](https://img.shields.io/badge/gRPC-author.v1-244C5A?logo=grpc&logoColor=white)](proto/author/v1/author.proto)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-um_banco_por_servi%C3%A7o-4169E1?logo=postgresql&logoColor=white)](spec/spec.md#dono-dos-dados-e-fronteiras-entre-servi%C3%A7os)
[![Guia](https://img.shields.io/badge/guia-de_leitura-8A2BE2)](docs/guia-de-leitura.md)
[![Curso](https://img.shields.io/badge/curso-PT--BR_%7C_EN-orange)](docs/learning/README.md)
[![English](https://img.shields.io/badge/README-English-lightgrey)](README.en.md)

Blog editorial dividido em microsserviços, feito para aprender como os serviços se separam, como se autenticam e como conversam. Quem entra no backoffice é um **usuário** (serviço de autenticação); quem assina um artigo é um **autor** (serviço de autores); os artigos ficam em outro serviço, que guarda só o `author_id`. Cada serviço tem seu banco e sua stack, e o que os une são contratos: um JWT RS256 e um arquivo `.proto`.

A especificação completa está em [`spec/spec.md`](spec/spec.md). Para aprender o raciocínio (requisitos, arquitetura e decisões, etapa por etapa), siga o [curso](docs/learning/README.md), em português e inglês. Para estudar o código, use o [guia de leitura](docs/guia-de-leitura.md). English version: [README.en.md](README.en.md).

## Estado atual

| Serviço | Stack | Estado |
|---|---|---|
| [`apps/web`](apps/web) | Next.js 16, React 19, TypeScript, Tailwind 4 | O login do backoffice usa o `auth-service` real (JWT RS256 validado por JWKS ou chave pública). Artigos e autores continuam **mockados** em memória ([ADR-0001](docs/adr/0001-frontend-nextjs-bff-and-mock-boundary.md)); o BFF ainda não chama o `author-service` nem o `content-service` |
| [`services/auth-service`](services/auth-service) | FastAPI, SQLAlchemy 2, PostgreSQL | Pronto: login, JWT RS256, JWKS, health e seed do admin |
| [`services/author-service`](services/author-service) | Node 26, Fastify 5, `@grpc/grpc-js`, PostgreSQL | Pronto: API admin e pública, servidor gRPC e seed |
| [`services/content-service`](services/content-service) | Laravel 13, PHP 8.3, PostgreSQL | Pronto com testes e seed. O cliente gRPC para o `author-service` está implementado e foi provado contra o servidor real (driver `grpc`), mas o driver padrão continua sendo o stub. Passo a passo em [`GUIA-GRPC-PHP.md`](GUIA-GRPC-PHP.md). O `composer.lock` exige PHP 8.4 ou superior, embora o `composer.json` declare `^8.3` |

O que foi medido: o `auth-service` tem 82 testes (`pytest`) e o `author-service` tem 77 (`node:test`), todos contra PostgreSQL real e passando. Os dois foram também executados como processos reais: o token emitido pelo `auth-service` foi aceito pelo `author-service` nos dois modos de validação (chave pública e JWKS), e um cliente gRPC externo aos testes consultou o servidor.

O cliente gRPC do `content-service` tem 10 testes novos (a suíte do serviço passa com 21) e foi chamado contra o `author-service` real em uma execução manual; não rodei a publicação de artigo de ponta a ponta por HTTP com os dois serviços reais. O que **não** foi verificado: o `apps/web` contra os serviços reais, a execução em contêiner e o `403` com um token real. O detalhe está em [`spec/spec.md`](spec/spec.md), nas seções "Estado da implementação". Não há CI configurada neste repositório.

## Como funciona

```mermaid
flowchart LR
    Browser["Navegador"]
    subgraph Web["apps/web (Next.js)"]
        Pages["Paginas"]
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
    Content -- "gRPC + token de servico" --> Author
    Auth --- DBAuth
    Author --- DBAuthor
    Content --- DBContent
    Auth -. "JWKS (chave publica)" .-> Author
    Auth -. "chave publica" .-> Content
```

As setas tracejadas são só a chave pública: os serviços validam o token sem chamar o `auth-service` a cada requisição. No estado atual, o BFF já usa o `auth-service` real no login, mas artigos e autores ainda vêm de dados mockados; a ligação do BFF com o `author-service` e o `content-service` é a Etapa 4 do spec.

### Fluxo 1: login e acesso ao backoffice

```mermaid
sequenceDiagram
    actor Editor
    participant BFF as BFF (Next.js)
    participant Auth as auth-service
    participant Author as author-service

    Editor->>BFF: e-mail e senha
    BFF->>Auth: POST /v1/auth/login
    alt credenciais validas
        Auth-->>BFF: 200 JWT RS256 (8h)
        BFF-->>Editor: cookie httpOnly com o token
    else senha errada, e-mail inexistente ou usuario inativo
        Auth-->>BFF: 401 (mesma mensagem nos tres casos)
    else 5 falhas em 15 min para o e-mail
        Auth-->>BFF: 429 + Retry-After
    end
    Editor->>BFF: abre /admin/authors
    BFF->>Author: GET /v1/admin/authors + Bearer JWT
    Author->>Author: valida assinatura, iss, aud, exp e roles
    Author-->>BFF: 200 lista de autores
```

### Fluxo 2: publicar um artigo

```mermaid
sequenceDiagram
    actor Editor
    participant Content as content-service
    participant Author as author-service

    Editor->>Content: publicar artigo
    Content->>Author: gRPC GetAuthorForPublication(author_id)
    alt autor ativo
        Author-->>Content: eligible_for_publication = true
        Content-->>Editor: 200 artigo publicado
    else autor inativo
        Author-->>Content: eligible_for_publication = false
        Content-->>Editor: 422 regra de dominio
    else autor inexistente (NOT_FOUND)
        Author-->>Content: status NOT_FOUND
        Content-->>Editor: 422 autor nao encontrado
    else author-service indisponivel
        Content-->>Editor: 503 problem+json
    end
```

O fluxo 2 está implementado e testado por partes: o gateway PHP foi chamado contra o `author-service` real e as respostas `422` e `503` têm teste. A publicação de ponta a ponta, por HTTP, com os dois serviços reais, não foi executada.

- **O BFF é o único cliente dos serviços.** O navegador nunca chama um serviço diretamente.
- **Cada serviço é dono do seu banco.** O `content-service` guarda só `author_id` e pergunta ao `author-service` por gRPC. O `author-service` nunca consulta o `content-service`; se o backoffice quiser contar artigos por autor, o BFF junta as duas respostas.
- **Autenticação sem consulta ao banco de outro serviço.** O `auth-service` assina o token com a chave privada. Os outros serviços só precisam da chave pública, por isso a assinatura é assimétrica (RS256).
- **Usuário e autor são coisas diferentes.** Não há vínculo entre `user_id` e `author_id`.

### Contrato do JWT

| Claim | Valor |
|---|---|
| `alg` / `kid` | `RS256` / SHA-256 da chave pública, igual ao `kid` do JWKS |
| `iss` | `auth-service` |
| `aud` | `backoffice` |
| `sub` | UUID do usuário |
| `roles` | `["admin"]` ou `["editor"]` |
| `scope` | `backoffice` |
| `exp` | emissão + 28800 s por padrão (`AUTH_ACCESS_TOKEN_TTL_SECONDS`) |

Tem acesso ao backoffice quem possui `admin` ou `editor` em `roles`, ou `backoffice` em `scope`. A regra é a mesma no `content-service` e no `author-service`.

## Curso: aprenda como foi feito

Uma aula por etapa do projeto, em português e inglês, para entender o raciocínio (requisitos, arquitetura e decisões) e não só o código. Cada aula traz o problema, as decisões com motivo, o que deu errado, o que foi verificado e o que não foi, e exercícios. Índice completo em [`docs/learning/`](docs/learning/README.md).

| # | Aula | Pergunta central | PT | EN |
|---|---|---|---|---|
| 1 | Do problema aos requisitos | O que é requisito e o que é decisão? | [ler](docs/learning/pt-BR/01-requisitos.md) | [read](docs/learning/en/01-requirements.md) |
| 2 | Arquitetura e fronteiras | Quem é dono de cada dado e para onde apontam as setas? | [ler](docs/learning/pt-BR/02-arquitetura.md) | [read](docs/learning/en/02-architecture.md) |
| 3 | O `auth-service` | Como montar um login seguro? | [ler](docs/learning/pt-BR/03-auth-service.md) | [read](docs/learning/en/03-auth-service.md) |
| 4 | O `author-service` | Como regras de negócio viram camadas de código? | [ler](docs/learning/pt-BR/04-author-service.md) | [read](docs/learning/en/04-author-service.md) |
| 5 | gRPC e cliente PHP | Como uma falha de rede é traduzida para o sistema? | [ler](docs/learning/pt-BR/05-grpc-e-cliente-php.md) | [read](docs/learning/en/05-grpc-and-php-client.md) |
| 6 | Frontend e BFF | Por que construir contra um mock? | [ler](docs/learning/pt-BR/06-web-bff.md) | [read](docs/learning/en/06-web-bff.md) |
| 7 | Verificação e próximos passos | Como saber que funciona? | [ler](docs/learning/pt-BR/07-verificacao-e-proximos-passos.md) | [read](docs/learning/en/07-verification-and-next-steps.md) |

Estado: as 7 aulas estão escritas. A Aula 6 se apoia em leitura parcial do `apps/web` e diz isso no topo.

## Começando

Requisitos: Node 24 ou superior (`engines` do `author-service`) e Python 3.12 ou superior (`requires-python` do `auth-service`), mas só testei com Node 26 e Python 3.14. Para o `content-service`, PHP 8.4 ou superior com Composer (o `composer.lock` exige; o `composer.json` declara `^8.3`). E um PostgreSQL por serviço. Não há Docker Compose neste repositório ainda; para ter um banco local descartável:

```sh
docker run -d --name blog-postgres -e POSTGRES_USER=<usuario> -e POSTGRES_PASSWORD=<senha-local> \
  -p 127.0.0.1:5433:5432 postgres:17-alpine
# crie um banco por serviço: auth_service, author_service e content_service
```

**auth-service** (porta 8010):

```sh
cd services/auth-service
python -m venv .venv && .venv/bin/pip install -e '.[dev]'
openssl genrsa -out /caminho/fora/do/repo/private.pem 2048     # a chave nunca entra no git
export DATABASE_URL=... AUTH_JWT_PRIVATE_KEY="$(cat /caminho/fora/do/repo/private.pem)" \
       AUTH_JWT_ISSUER=auth-service AUTH_JWT_AUDIENCE=backoffice APP_ENV=local
.venv/bin/alembic upgrade head
SEED_ENABLED=true SEED_ADMIN_EMAIL=<email> SEED_ADMIN_PASSWORD=<senha> .venv/bin/python -m app.cli seed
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

**content-service** e **apps/web**: siga o [README do content-service](services/content-service/README.md) e o [README do web](apps/web/README.md). Eu não executei esses dois passos ao montar este README.

Fazendo login e chamando o `author-service` com o token recebido:

```sh
TOKEN=$(curl -s -X POST http://127.0.0.1:8010/v1/auth/login -H 'content-type: application/json' \
  -d '{"email":"<email>","password":"<senha>"}' | python3 -c 'import json,sys;print(json.load(sys.stdin)["access_token"])')
curl -s http://127.0.0.1:8020/v1/admin/authors -H "authorization: Bearer $TOKEN"
```

## Versões

As versões abaixo foram as instaladas e testadas em 2026-12-16 (Node 26.13.1 e Python 3.14.6 na máquina de desenvolvimento).

| Serviço | Principais dependências |
|---|---|
| `auth-service` | fastapi 0.168.1, SQLAlchemy 2.1.10, psycopg 3.3.10, alembic 1.20.1, argon2-cffi 25.1.0, PyJWT 2.15.1, cryptography 51.0.1 |
| `author-service` | fastify 5.12.10, @grpc/grpc-js 1.14.7, @grpc/proto-loader 0.8.1, jose 6.3.1, pg 8.23.1, zod 4.6.7, node-pg-migrate 9.0.1, typescript 7.0.2 |
| `content-service` | laravel/framework ^13.17, PHP ^8.3 |
| `apps/web` | next 16.5.2, react 19.3.1, tailwindcss 4.3.3 |

## Testes

```sh
# auth-service: o pytest recria o schema do banco de TEST_DATABASE_URL
cd services/auth-service && TEST_DATABASE_URL=postgresql+psycopg://... .venv/bin/pytest

# author-service: só aceita bancos cujo nome contém "test"
cd services/author-service && TEST_DATABASE_URL=postgresql://... npm test && npm run typecheck

# content-service (imagem Docker com a extensão grpc: veja GUIA-GRPC-PHP.md)
cd services/content-service && php artisan test
```

## Estrutura

| Caminho | O que contém |
|---|---|
| `spec/spec.md` | especificação: regras de negócio, endpoints, contratos e estado de cada etapa |
| `docs/adr/` | decisões de arquitetura do frontend |
| `docs/auth-service/`, `docs/author-service/` | planos de implementação, com tarefas e critérios de aceite |
| `docs/learning/` | curso em português e inglês: requisitos, arquitetura e decisões, uma aula por etapa |
| `docs/guia-de-leitura.md` | roteiro para estudar o código dos serviços |
| `GUIA-GRPC-PHP.md` | passo a passo do cliente gRPC em PHP |
| `proto/author/v1/author.proto` | contrato gRPC entre `content-service` e `author-service` |
| `apps/web/` | blog público e backoffice (Next.js) |
| `services/*/` | os três serviços, cada um com README, migrations, seed e testes |

## Limitações

- O login limita tentativas por e-mail (5 falhas em 15 minutos), mas o contador fica na memória do processo. Não há refresh token nem logout no servidor: um token continua válido até o `exp`.
- O gRPC do `author-service` usa um token de serviço em metadata; mTLS não foi implementado.
- Só há uma chave de assinatura. O JWKS já usa `kid` e lista de chaves, mas a rotação não foi implementada.
- `GET /v1/authors/{slug}/articles` e a contagem de artigos por autor (pós-MVP) não existem.
- O banco de teste e os arquivos de ambiente ficam por conta de quem roda; não há Compose nem CI.
