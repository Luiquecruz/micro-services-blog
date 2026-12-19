# Gerenciamento de autores

## Objetivo

Permitir que usuários autenticados no backoffice cadastrem e gerenciem perfis de autores. Ao criar ou editar um artigo, o usuário pode escolher qualquer autor elegível. O autor não precisa ter uma conta de acesso ao sistema.

Esta especificação cobre o domínio do `author-service`, sua integração com `auth-service`, `content-service` e backoffice (Next.js), o seed de dados iniciais e o plano de implementação por etapas.

---

## Separação entre usuários e autores

- **Usuário:** conta usada para entrar no backoffice; gerenciada pelo `auth-service`.
- **Autor:** perfil editorial associado a artigos; gerenciado pelo `author-service`.
- Um usuário não é automaticamente um autor.
- Não há vínculo obrigatório entre `user_id` e `author_id` nesta versão.
- Qualquer usuário autenticado e autorizado a acessar o backoffice pode gerenciar autores e atribuí-los a artigos.

---

## Serviços e stacks

| Serviço | Papel | Stack | Estado |
|---|---|---|---|
| `apps/web` | Blog público, backoffice e BFF | Next.js 16, React 19, TypeScript, Tailwind 4 | Implementado; login pelo `auth-service` real, artigos e autores mockados |
| `content-service` | Artigos; cliente gRPC do `author-service` | Laravel 13, PHP 8.3, PostgreSQL | Implementado; cliente gRPC conectado (driver `grpc`), driver padrão ainda `stub` |
| `author-service` | Autores; API HTTP e servidor gRPC | Node, Fastify, `@grpc/grpc-js` | Implementado |
| `auth-service` | Login e emissão de JWT | FastAPI, PostgreSQL | Implementado (Etapa 0) |

---

## Dono dos dados e fronteiras entre serviços

O `author-service` é a única fonte de verdade para os dados de autores.

O `content-service`:

- guarda somente o `author_id` associado ao artigo;
- não lê diretamente o banco do `author-service`;
- solicita ao `author-service`, via gRPC, a validação de elegibilidade durante a publicação;
- obtém os dados públicos do autor (unitário e em lote) via gRPC para apresentar artigos.

**Sem dependência cíclica:** o `author-service` não consulta o banco nem as APIs do `content-service`. Caso o backoffice exiba se um autor possui artigos associados, essa informação deve ser agregada no Next.js (BFF) consultando ambos os serviços.

---

## Modelo de dados e regras de negócio

### Campos do autor

| Campo | Tipo / Formato | Obrigatório | Regras |
|---|---|---|---|
| `id` | UUID | Sim (imutável) | Chave primária gerada na criação; não pode ser alterada. |
| `name` | String | Sim | Nome público do autor; normalizado com `trim`; 2 a 120 caracteres. |
| `slug` | String (único) | Sim | Identificador da URL pública; unicidade case-insensitive; armazenado em minúsculas; padrão `^[a-z0-9]+(?:-[a-z0-9]+)*$`; 2 a 120 caracteres; normalizado no servidor. |
| `bio` | String \| `null` | Não | Biografia pública em texto puro; até 1000 caracteres; `null` quando vazia. |
| `avatar_url` | String \| `null` | Não | URL da imagem; até 500 caracteres; esquema restrito a `https://`; `null` quando vazia. |
| `status` | Enum (`active`, `inactive`) | Sim | Estado do autor; padrão `active` na criação. |
| `created_at` | Timestamp UTC | Sim | Data/hora de criação em ISO-8601 (UTC). |
| `updated_at` | Timestamp UTC | Sim | Data/hora da última atualização em ISO-8601 (UTC). |

### Elegibilidade e ciclo de vida

- Um autor está **elegível para publicação** exclusivamente quando `status = active`.
- **Sem exclusão permanente:** nesta versão, não existe endpoint `DELETE` nem exclusão definitiva de autores. Autores que não devem mais receber novas publicações são marcados como `inactive`, preservando a integridade referencial e o histórico dos artigos já publicados.

### Regras para autor inativo

- **Novos artigos e novas publicações:** autores com `status = inactive` não aparecem como opção selecionável para novos artigos e têm a publicação bloqueada via gRPC (`eligible_for_publication = false`).
- **Rascunhos:**
  - Um rascunho pode ser salvo com `author_id = null` ou mantendo um autor que foi inativado posteriormente.
  - A publicação do rascunho é bloqueada até que um autor `active` seja selecionado.
- **Artigos já publicados cujo autor foi inativado:**
  - O artigo continua preservando a referência e exibindo o nome e o avatar do autor (o contrato gRPC de leitura pública retorna os dados do autor com `is_active = false`).
  - Na interface pública, quando `is_active = false`, o nome do autor é exibido sem link para `/authors/{slug}`, pois o endpoint HTTP público `GET /v1/authors/{slug}` retorna `404 Not Found` para autores inativos.
  - **Edição de artigo já publicado:** é permitido salvar alterações de conteúdo mantendo o `author_id` inativo original; caso o editor altere o `author_id`, o novo autor escolhido precisa estar `active`.

### Alteração de `slug`

- A edição de `slug` é permitida via `PATCH`, sujeita à normalização no servidor e verificação de unicidade (`409 Conflict` em caso de colisão).
- **Decisão da v1:** não há histórico de slugs nem redirecionamento automático `301`; após a alteração, URLs com o slug anterior passam a retornar `404 Not Found`.

---

## Autenticação e autorização

- **Endpoints administrativos HTTP (`/v1/admin/**`):**
  - Requerem autenticação válida. O Next.js (server-side / BFF) encaminha ao `author-service` a identidade autenticada do usuário via header `Authorization: Bearer <token>`.
  - O token é um JWT RS256 emitido pelo `auth-service` (contrato em "Auth Service") e validado pelo `author-service` usando JWKS ou chave pública configurada por variável de ambiente, sem consultar o banco do `auth-service`. O `iss` e o `aud` do token também são validados.
  - Token ausente, inválido ou expirado retorna `401 Unauthorized`; usuário autenticado sem permissão de acesso ao backoffice retorna `403 Forbidden`. Tem permissão quem possui `admin` ou `editor` em `roles`, ou `backoffice` em `scope` (mesma regra já implementada no `content-service`).
- **Endpoints públicos HTTP (`/v1/authors/**`):** acessíveis sem autenticação.
- **Comunicação gRPC interna (`content-service -> author-service`):**
  - Restrita à rede privada entre serviços.
  - Em ambientes não locais, deve utilizar autenticação serviço-a-serviço (mTLS ou token via metadata) lida estritamente de variáveis de ambiente com validação *fail-fast*.
- **Gestão de segredos:** nenhuma credencial, chave privada, token ou fallback sensível deve ser hardcoded em código, scripts, Compose ou documentação. Variáveis obrigatórias ausentes ou vazias devem encerrar o processo imediatamente com erro.

---

## Auth Service

### Papel

O `auth-service` responde "quem é você e pode entrar no backoffice?". Guarda os usuários do backoffice e suas senhas (com hash), faz o login e emite o JWT. Publica a chave pública para que outros serviços validem o token sem consultar o banco dele. Não conhece autores nem artigos.

### Decisões

| # | Decisão | Motivo |
|---|---|---|
| D1 | Código em `services/auth-service`, FastAPI com PostgreSQL, SQLAlchemy 2 e Alembic. | FastAPI foi escolhido pelo time; PostgreSQL é o banco já usado pelo `content-service`. As versões das bibliotecas são confirmadas na documentação oficial na fase de plano. |
| D2 | JWT assinado com RS256. | É o único algoritmo que o middleware do `content-service` aceita, e permite que os outros serviços validem só com a chave pública. |
| D3 | Papel único por usuário (`admin` ou `editor`), emitido no claim `roles` como lista de um item. | É o que o middleware do `content-service` já lê; evita modelar permissões que ninguém usa ainda. |
| D4 | A v1 não tem refresh token, logout no servidor nem API de gestão de usuários. | Escopo aprovado para a primeira entrega; o único usuário vem do seed. |
| D5 | TTL do token de 8h, configurável. | Sem refresh, 1h obrigaria o editor a entrar de novo no meio do trabalho; 8h iguala a sessão do mock atual do BFF. Reavaliar quando houver refresh. |
| D6 | A troca do `mock-auth` no Next.js fica fora da Etapa 0. | Mantém a entrega do `auth-service` testável sozinha; o BFF passa a chamá-lo na Etapa 4. Atualização: a autenticação do BFF já usa o `auth-service` (commit `63a4045`); artigos e autores seguem mockados. |

D3, D5 e D6 são escolhas de implementação, não pedidos do usuário.

### Fora da v1

Refresh token, logout no servidor (revogação), cadastro e edição de usuários pela API, troca e recuperação de senha, MFA.

### Modelo de dados: `users`

| Campo | Tipo / Formato | Obrigatório | Regras |
|---|---|---|---|
| `id` | UUID | Sim (imutável) | Chave primária gerada na criação; vira o claim `sub`. |
| `email` | String (único) | Sim | Normalizado com `trim` e minúsculas; unicidade case-insensitive; até 254 caracteres. |
| `password_hash` | String | Sim | Argon2id gerado em tempo de execução; a senha nunca é armazenada nem logada. |
| `role` | Enum (`admin`, `editor`) | Sim | Vira o claim `roles`. |
| `is_active` | Boolean | Sim | Padrão `true`; usuário inativo não consegue entrar. |
| `created_at` / `updated_at` | Timestamp UTC | Sim | ISO-8601 (UTC). |

Não há vínculo com autores (ver "Separação entre usuários e autores").

### Endpoints

- `POST /v1/auth/login`
  - Corpo: `{ "email": "...", "password": "..." }`.
  - `200 OK`: `{ "access_token": "...", "token_type": "Bearer", "expires_in": 28800 }`.
  - `401 Unauthorized`: e-mail inexistente, senha errada ou usuário inativo, sempre com a mesma mensagem, para não revelar quais e-mails existem. Quando o e-mail não existe, o servidor ainda calcula um hash fictício para não denunciar o caso pelo tempo de resposta.
  - `422 Unprocessable Entity`: e-mail com formato inválido, ou senha vazia ou acima de 1024 caracteres.
  - `400 Bad Request`: corpo malformado.
- `GET /.well-known/jwks.json`
  - `200 OK` com `{ "keys": [{ "kty": "RSA", "use": "sig", "alg": "RS256", "kid": "...", "n": "...", "e": "..." }] }` e `Cache-Control: public, max-age=300`.
- `GET /health`
  - `200 OK` quando o serviço e o banco respondem.

Erros seguem `application/problem+json` (mesmo formato do `author-service`).

### Token JWT

Header: `alg = RS256`, `typ = JWT`, `kid` igual ao do JWKS.

| Claim | Valor |
|---|---|
| `iss` | `AUTH_JWT_ISSUER` (padrão `auth-service`) |
| `aud` | `AUTH_JWT_AUDIENCE` (padrão `backoffice`) |
| `sub` | `users.id` |
| `iat`, `exp` | Emissão e expiração; `exp = iat + AUTH_ACCESS_TOKEN_TTL_SECONDS` |
| `jti` | UUID único por token |
| `roles` | `["admin"]` ou `["editor"]` |
| `scope` | `backoffice` |

O `content-service` lê a chave pública em `AUTH_JWT_PUBLIC_KEY`. Ela precisa ser a pública do mesmo par usado pelo `auth-service`.

### Configuração (fail-fast)

O serviço encerra na inicialização se uma variável obrigatória estiver ausente, vazia ou com o valor `CHANGE_ME`.

- Obrigatórias: `DATABASE_URL`, `AUTH_JWT_PRIVATE_KEY` (PEM RSA, mínimo 2048 bits), `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE`, `APP_ENV`.
- Opcionais: `AUTH_ACCESS_TOKEN_TTL_SECONDS` (padrão `28800`), `AUTH_LOGIN_MAX_FAILURES` (padrão `5`) e `AUTH_LOGIN_WINDOW_SECONDS` (padrão `900`).
- Seed: `SEED_ENABLED`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`.
- O serviço não gera chave por conta própria: sem chave configurada, ele não sobe.

### Seed

Comando `python -m app.cli seed`, seguindo os princípios de "Seed de dados iniciais": exige `SEED_ENABLED=true` e `APP_ENV` em `local` ou `development`, é idempotente (reexecutar não duplica nem falha; o usuário é localizado pelo e-mail) e gera o hash da senha em tempo de execução. Cria um usuário com `role = admin`, sem vínculo com nenhum autor.

### Riscos

- **Logout não revoga o token:** o BFF apaga o cookie, mas o JWT continua válido até o `exp` (até 8h). Mitigação na v1: TTL curto o bastante para o caso de uso; revogação entra com refresh token.
- **Força bruta no login:** o login bloqueia um e-mail por 15 minutos após 5 falhas seguidas, com `429` e `Retry-After`. O contador fica na memória do processo: reinicia junto com o serviço e, com várias instâncias, cada uma conta separado. Um atacante que conhece o e-mail de um editor consegue bloqueá-lo de propósito (negação de serviço); aceito na v1 porque o bloqueio expira sozinho.
- **Rotação de chave:** a v1 tem uma só chave. O JWKS já usa `kid` e lista de chaves, então a rotação futura não quebra o formato.
- **Chave pública copiada à mão:** enquanto o `content-service` ler `AUTH_JWT_PUBLIC_KEY`, trocar a chave exige atualizar os dois serviços.

### Questões abertas

- **Q1 (fechada):** o login limita tentativas **por e-mail**, em memória, com 5 falhas em 15 minutos (`AUTH_LOGIN_MAX_FAILURES`, `AUTH_LOGIN_WINDOW_SECONDS`). Não há limite por IP: o único cliente do `auth-service` é o BFF, então todo login chega do mesmo IP e um limite por IP bloquearia todos os editores de uma vez. O contador no banco só se justifica quando houver mais de uma instância.
- **Q2 (fechada):** o TTL padrão continua em 8h, configurável. Reavaliar quando houver refresh token.

### Estado da implementação (Etapa 0)

Implementado em `services/auth-service` (Python 3.14, FastAPI 0.168, SQLAlchemy 2.1, PostgreSQL 17).

- **Verificado:** suíte `pytest` com 66 testes passando contra PostgreSQL real, incluindo o ciclo `alembic downgrade base` e `upgrade head`. Servidor real iniciado com `uvicorn`, migration e seed rodados pelo CLI, e chamadas HTTP: `GET /health` 200; `GET /.well-known/jwks.json` 200 com `Cache-Control: public, max-age=300`; login válido 200 (e-mail com maiúsculas e espaços aceito); senha errada e e-mail inexistente 401; JSON malformado 400; e-mail inválido e senha vazia 422; rota inexistente 404 em `problem+json`; seed repetido sem duplicar; seed bloqueado com `APP_ENV=production`. A assinatura do token foi conferida de forma independente com `openssl dgst -sha256 -verify` contra a chave pública (`Verified OK`) e falhou com o payload adulterado. `kid`, `iss`, `aud`, `roles`, `scope` e TTL de 28800s conferem com o contrato.
- **Não verificado:** o token ainda não foi apresentado ao middleware `AuthenticateBackofficeJwt` do `content-service`, porque não há PHP na máquina de desenvolvimento. A equivalência é apenas por OpenSSL (a mesma primitiva de `openssl_verify`). Falta também rodar o serviço em contêiner e testar concorrência de logins.
- **Limite de tentativas (Q1):** 82 testes passam (16 do limitador e do `429`). Valem só dentro de um processo; não há teste com duas instâncias.

---

## Backoffice (Next.js)

Adicionar a seção `/admin/authors` no Next.js. O backoffice não consulta o banco de autores diretamente: todas as chamadas ao `author-service` acontecem no servidor do Next.js (BFF).

### Funcionalidades de `/admin/authors`

- Listar autores com paginação, busca por nome/slug e filtro por status (`all`, `active`, `inactive`).
- Criar autor (a UI pode sugerir o `slug` a partir do `name`, mas a normalização e validação autoritativas ocorrem no servidor).
- Editar `name`, `slug`, `bio` e `avatar_url`.
- Ativar ou inativar autor (com confirmação clara sobre impacto em rascunhos e exibição pública).
- Indicar se o autor possui artigos associados *(etapa pós-MVP, agregada no BFF via `content-service`)*.

### Regras no formulário de artigo

- O campo `author_id` pode ser nulo em rascunhos, mas é **obrigatório para publicação**.
- A lista padrão de seleção exibe somente autores com `status = active`.
- Não permitir selecionar um autor `inactive` para uma publicação nova.
- Se um **rascunho** já tiver um autor que foi inativado, exibir o autor atual com aviso visual e exigir a escolha de um autor `active` antes de publicar.
- Se um **artigo já publicado** tiver um autor que foi inativado, permitir salvar edições mantendo o autor atual, ou trocar para um autor `active`.

---

## Endpoints HTTP do Author Service

### Padrão de respostas de erro

Os erros HTTP devem seguir formato estruturado (`application/problem+json`, RFC 7807) contendo `type`, `title`, `status`, `detail` e, quando aplicável, `errors` por campo:

- `400 Bad Request`: payload malformado, UUID inválido ou parâmetros de query inválidos.
- `401 Unauthorized`: credencial ausente, inválida ou expirada.
- `403 Forbidden`: usuário sem autorização para o backoffice.
- `404 Not Found`: autor não encontrado (ou inativo em rotas públicas).
- `409 Conflict`: `slug` já utilizado por outro autor.
- `422 Unprocessable Entity`: violação de regra de validação de campos (ex.: tamanho, formato de slug, URL fora de `https://`, tentativa de alterar campo imutável/proibido no `PATCH`).

### Endpoints administrativos

Todos os endpoints abaixo exigem autenticação e autorização válidas:

- `GET /v1/admin/authors?query=&status=&page=1&page_size=20`
  - Lista autores com paginação.
  - `query`: filtro opcional case-insensitive aplicado em `name` e `slug`.
  - `status`: opcional (`active` ou `inactive`; omitido retorna todos).
  - `page`: inteiro >= 1 (padrão `1`).
  - `page_size`: inteiro entre `1` e `100` (padrão `20`).
  - Ordenação padrão determinística: `name ASC, id ASC`.
  - Resposta `200 OK`:
    ```json
    {
      "items": [],
      "page": 1,
      "page_size": 20,
      "total": 0
    }
    ```
- `POST /v1/admin/authors`
  - Cria um autor com `status = active` e retorna `201 Created`.
  - `name` e `slug` são obrigatórios (se `slug` for enviado, é normalizado e validado no servidor).
- `GET /v1/admin/authors/{id}`
  - Retorna os detalhes completos de um autor (`200 OK`), ativo ou inativo.
- `PATCH /v1/admin/authors/{id}`
  - Atualiza os campos editáveis (`name`, `slug`, `bio`, `avatar_url`) com semântica JSON Merge Patch: campos omitidos são preservados; enviar `null` em `bio` ou `avatar_url` limpa o campo.
  - Rejeita tentativa de alterar `id` ou `status` por este endpoint (`422 Unprocessable Entity`).
- `POST /v1/admin/authors/{id}/activate`
  - Marca o autor como `active`. Operação idempotente (`200 OK` mesmo se já estiver `active`).
- `POST /v1/admin/authors/{id}/deactivate`
  - Marca o autor como `inactive`. Operação idempotente (`200 OK` mesmo se já estiver `inactive`).

Nesta versão, não há endpoint `DELETE /v1/admin/authors/{id}`.

### Endpoints públicos

- `GET /v1/authors/{slug}`
  - Retorna `200 OK` apenas com os dados públicos (`id`, `name`, `slug`, `bio`, `avatar_url`) de um autor com `status = active`.
  - Retorna `404 Not Found` se o autor não existir ou estiver `inactive`.
- `GET /v1/authors/{slug}/articles` *(opcional — etapa pós-MVP)*
  - Se implementado, deve obter os artigos publicados por meio do `content-service`, sem consultar seu banco diretamente, retornando `404 Not Found` caso o autor não exista ou esteja `inactive`.

Nesta versão, **não há** endpoint público de listagem geral (`GET /v1/authors`).

---

## Contrato gRPC entre Content Service e Author Service

O `author-service` expõe ao `content-service` operações para validar elegibilidade na publicação e obter dados públicos de autores (unitário e em lote, evitando chamadas N+1 em listagens de artigos).

```proto
syntax = "proto3";

package author.v1;

service AuthorService {
  rpc GetAuthorForPublication(GetAuthorForPublicationRequest)
      returns (GetAuthorForPublicationResponse);

  rpc GetPublicAuthor(GetPublicAuthorRequest)
      returns (GetPublicAuthorResponse);

  rpc BatchGetPublicAuthors(BatchGetPublicAuthorsRequest)
      returns (BatchGetPublicAuthorsResponse);
}

message PublicAuthor {
  string author_id = 1;
  string name = 2;
  string slug = 3;
  string bio = 4;
  string avatar_url = 5;
  bool is_active = 6;
}

message GetAuthorForPublicationRequest {
  string author_id = 1;
}

message GetAuthorForPublicationResponse {
  string author_id = 1;
  string name = 2;
  string slug = 3;
  bool eligible_for_publication = 4;
}

message GetPublicAuthorRequest {
  string author_id = 1;
}

message GetPublicAuthorResponse {
  PublicAuthor author = 1;
}

message BatchGetPublicAuthorsRequest {
  repeated string author_ids = 1;
}

message BatchGetPublicAuthorsResponse {
  map<string, PublicAuthor> authors = 1;
}
```

### Semântica e limites do contrato gRPC

- `INVALID_ARGUMENT`: retornado quando `author_id` estiver vazio ou não for um UUID válido, ou quando `author_ids` estiver vazio ou exceder o limite de **100** itens por chamada.
- `NOT_FOUND`: retornado em `GetAuthorForPublication` e `GetPublicAuthor` quando o `author_id` não existir na base.
- `GetAuthorForPublication`:
  - Autor existente e `active` -> `OK` com `eligible_for_publication = true`.
  - Autor existente e `inactive` -> `OK` com `eligible_for_publication = false`.
- `GetPublicAuthor`:
  - Retorna `OK` mesmo quando o autor estiver `inactive` (preenchendo `is_active = false`), permitindo que o `content-service` exiba a autoria de artigos já publicados sem linkar para perfil inativo.
- `BatchGetPublicAuthors`:
  - Retorna `OK` com o mapa `authors` contendo apenas os IDs encontrados (incluindo autores `inactive` com `is_active = false`), omitindo IDs inexistentes sem falhar o lote inteiro.
  - Timeout recomendado no chamador (`content-service`): entre 1s e 2s.

---

## Seed de dados iniciais

### Princípios arquiteturais

1. **Um seed independente por serviço:** `auth-service`, `author-service` e `content-service` possuem, cada um, seu próprio comando/script de seed operando exclusivamente sobre o seu respectivo banco.
2. **Orquestração local:** para ambiente de desenvolvimento, um comando orquestrador (ex.: `make seed` ou profile `seed` no Docker Compose) executa as migrations e dispara os seeds na ordem `auth-service` -> `author-service` -> `content-service`.
3. **Idempotência obrigatória:** reexecutar o seed não deve falhar nem duplicar registros (ex.: `ON CONFLICT (id) DO NOTHING` ou equivalente).
4. **Bloqueio por ambiente:** o seed de dados fictícios não deve rodar automaticamente no boot das APIs nem em produção. Deve exigir habilitação explícita por variáveis de ambiente (ex.: `SEED_ENABLED=true` e `APP_ENV` em `local` ou `development`), falhando rapidamente caso contrário.
5. **Segurança de credenciais:**
   - Nenhuma senha, token ou hash de senha pode ser hardcoded em código, scripts de seed, Compose ou arquivos de exemplo.
   - O seed do `auth-service` deve ler `$SEED_ADMIN_EMAIL` e `$SEED_ADMIN_PASSWORD` estritamente de variáveis de ambiente (validação *fail-fast* se ausentes ou vazias) e gerar o hash da senha em tempo de execução.
   - Arquivos `.env.example` devem conter apenas placeholders não funcionais (ex.: `SEED_ADMIN_PASSWORD=CHANGE_ME`).

### Fixtures determinísticas

Os autores iniciais utilizam UUIDs determinísticos para que o seed do `content-service` possa referenciá-los sem consultar o banco do `author-service`:

#### 1. `auth-service`
- **1 usuário administrador/editor** criado a partir de `$SEED_ADMIN_EMAIL` e `$SEED_ADMIN_PASSWORD`, sem vínculo com nenhum registro de autor (valida a separação entre Usuário e Autor).

#### 2. `author-service`
| ID (UUID determinístico) | `name` | `slug` | `status` | `bio` / `avatar_url` | Cenário coberto |
|---|---|---|---|---|---|
| `11111111-1111-4111-8111-111111111101` | Ana Silva | `ana-silva` | `active` | Preenchidos (`https://...`) | Fluxo feliz completo, perfil público e elegibilidade `true`. |
| `11111111-1111-4111-8111-111111111102` | Bruno Costa | `bruno-costa` | `active` | `null` / `null` | Renderização e serialização com campos opcionais nulos. |
| `11111111-1111-4111-8111-111111111103` | Carla Mendes | `carla-mendes` | `active` | Preenchidos (`https://...`) | Autor elegível sem artigos associados. |
| `11111111-1111-4111-8111-111111111104` | Diego Ferreira | `diego-ferreira` | `inactive` | Preenchidos (`https://...`) | Autor inativo: `404` público, `eligible_for_publication = false`, preservação em artigo publicado e bloqueio em rascunho. |

#### 3. `content-service` *(quando o serviço estiver disponível na etapa correspondente)*
- **2 artigos publicados** vinculados aos autores `...1101` (Ana Silva) e `...1102` (Bruno Costa).
- **1 artigo publicado** vinculado ao autor `...1104` (Diego Ferreira, `inactive`) — valida preservação histórica e exibição sem link público.
- **1 rascunho** vinculado ao autor `...1101` (Ana Silva, `active`).
- **1 rascunho** vinculado ao autor `...1104` (Diego Ferreira, `inactive`) — valida bloqueio de publicação até troca de autor.
- **1 rascunho** com `author_id = null` — valida que o campo é opcional no rascunho e obrigatório apenas na publicação.

---

## Estado da implementação do `author-service`

Implementado em `services/author-service` (Node 26, Fastify 5, `@grpc/grpc-js`, PostgreSQL 17): domínio, repositório, API HTTP admin e pública, servidor gRPC e seed.

- **Escolhas de implementação (não pedidas no spec):** `slug` obrigatório no `POST`; `POST` e `PATCH` rejeitam com `422` qualquer chave desconhecida; `slug` malformado em `GET /v1/authors/{slug}` responde `404`; gRPC protegido por token em metadata (`GRPC_AUTH_TOKEN`), obrigatório fora de `local`/`development`; JWT verificado por `AUTH_JWT_PUBLIC_KEY` ou `AUTH_JWKS_URL`.
- **Verificado:** 77 testes (`node:test`) contra PostgreSQL real e `tsc --noEmit` sem erros. Execução real: migration e seed pelo CLI (segunda execução não duplica; bloqueado com `APP_ENV=production`); JWT emitido pelo `auth-service` real aceito nos dois modos (chave pública e JWKS); `401` sem token e com token inválido; criação `201`, slug duplicado `409` (mesmo com caixa diferente), `PATCH` limpando `bio` com `null`, `PATCH` com `status` `422`, JSON malformado e `page_size=0` `400`; `GET /v1/authors/{slug}` `200` para ativo e `404` para inativo; `activate`/`deactivate` idempotentes. Cliente gRPC externo ao teste: elegibilidade de ativo e inativo, `is_active=false` para inativo, `NOT_FOUND`, `INVALID_ARGUMENT`, lote com ids repetidos e inexistentes, `UNAUTHENTICATED` sem token.
- **Não verificado:** o `403` com um token real do `auth-service` (ele só emite papéis `admin`/`editor`; o `403` está coberto apenas por teste com token assinado no próprio teste); a publicação de artigo de ponta a ponta por HTTP com o cliente gRPC do `content-service` (PHP) e este servidor reais (o gateway PHP foi chamado contra o servidor real por `tinker`, e o `503` foi testado com um gateway falso; ver `GUIA-GRPC-PHP.md`); execução em contêiner; carga e concorrência além do teste de dois `POST` simultâneos.
- **Fora desta entrega:** `GET /v1/authors/{slug}/articles`, contagem de artigos por autor, mTLS no gRPC.

---

## Etapas de implementação

### Etapa 0 — `auth-service` (login, JWT e JWKS)
- **Escopo:** projeto FastAPI em `services/auth-service`, tabela `users` com migration, `POST /v1/auth/login`, `GET /.well-known/jwks.json`, `GET /health`, emissão de JWT RS256 conforme o contrato de "Auth Service", configuração fail-fast e seed idempotente do admin.
- **Critério de aceite:** testes automatizados (`pytest`, dentro de `services/auth-service`) cobrindo: login válido retorna `200` com token cuja assinatura é verificada pela chave do JWKS e cujos claims (`iss`, `aud`, `sub`, `exp`, `roles`, `scope`) batem com o contrato; senha errada, e-mail inexistente e usuário inativo retornam `401` com a mesma mensagem; payload inválido retorna `422`; variável obrigatória ausente ou `CHANGE_ME` impede a inicialização; seed bloqueado fora de `local`/`development` e idempotente na segunda execução. Além disso, um token emitido pelo serviço é aceito pelo middleware do `content-service` em uma rota admin (`200`) e um token sem `roles` ou `scope` válido recebe `403`.

### Etapa 1 — Domínio, banco e seed do `author-service`
- **Escopo:** schema e migrations da tabela de autores (incluindo índice único case-insensitive em `slug`), regras de domínio (normalização, validação de campos, transições `active`/`inactive`), repositório e comando CLI de seed idempotente com trava de ambiente.
- **Critério de aceite:** testes unitários e de repositório cobrindo unicidade de `slug`, validações de `name`/`bio`/`avatar_url`, ativação/inativação idempotente e reexecução segura do seed.

### Etapa 2 — API HTTP do `author-service` e autenticação
- **Escopo:** implementação dos endpoints `/v1/admin/authors/**` e `GET /v1/authors/{slug}`, middleware de validação JWT (via JWKS/chave pública), respostas de erro em `application/problem+json`, paginação e filtros.
- **Critério de aceite:** testes de integração HTTP cobrindo `401`/`403`, criação (`201`), `409` em slug duplicado, `PATCH` com limpeza de nulos e bloqueio de `id`/`status`, idempotência de `/activate` e `/deactivate`, e `404` para autor inativo em `/v1/authors/{slug}`.

### Etapa 3 — Contrato gRPC, integração com `content-service` e seeds coordenados
- **Escopo:** geração dos stubs a partir do `.proto`, servidor gRPC no `author-service` (`GetAuthorForPublication`, `GetPublicAuthor`, `BatchGetPublicAuthors`), cliente gRPC no `content-service` com timeout e regras de publicação/edição de artigos, além do seed do `content-service` (o do `auth-service` é entregue na Etapa 0) e do comando orquestrador local.
- **Critério de aceite:** publicação bloqueada quando autor está `inactive` ou ausente, listagem de artigos usando chamada em lote sem N+1, preservação de artigo publicado com autor `inactive`, e execução completa do seed orquestrado em ambiente limpo e reexecução idempotente.

### Etapa 4 — Backoffice no Next.js (`/admin/authors` e formulário de artigos)
- **Escopo:** camada server-side (BFF) no Next.js integrando os endpoints HTTP do `author-service`, páginas/componentes de `/admin/authors` (listar, filtrar, criar, editar, ativar/inativar) e atualização do formulário de artigo (seletor apenas com ativos, bloqueio/aviso em rascunho com autor inativo, preservação em artigo já publicado).
- **Critério de aceite:** testes E2E cobrindo o fluxo completo de cadastro/edição/inativação de autor no backoffice e publicação/edição de artigos com os cenários do seed inicial.

### Etapa 5 — Evoluções opcionais (Pós-MVP)
- **Escopo:** indicador/contagem de artigos associados por autor agregado no BFF, endpoint `GET /v1/authors/{slug}/articles`, eventual listagem pública `GET /v1/authors` e suporte futuro a histórico/redirect de slugs alterados.
- **Critério de aceite:** implementado sem introduzir acoplamento direto de banco nem dependência cíclica do `author-service` para o `content-service`.
