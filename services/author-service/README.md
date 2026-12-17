# author-service

Perfis de autores do blog. API HTTP (Fastify) e servidor gRPC `author.v1.AuthorService`. Contrato em `spec/spec.md` e `proto/author/v1/author.proto`.

## Endpoints

| Método | Rota | Auth |
|---|---|---|
| `GET` `POST` | `/v1/admin/authors` | JWT RS256 (`roles` com `admin`/`editor` ou `scope` com `backoffice`) |
| `GET` `PATCH` | `/v1/admin/authors/{id}` | idem |
| `POST` | `/v1/admin/authors/{id}/activate` e `/deactivate` | idem |
| `GET` | `/v1/authors/{slug}` | pública; `404` para autor inativo |

gRPC: `GetAuthorForPublication`, `GetPublicAuthor`, `BatchGetPublicAuthors` (até 100 ids). Com `GRPC_AUTH_TOKEN` definido, toda chamada exige o metadata `authorization: Bearer <token>`; ele é obrigatório quando `APP_ENV` não é `local` nem `development`.

## Configuração

Copie `.env.example` para `.env`. Variáveis obrigatórias ausentes, vazias ou `CHANGE_ME` impedem a inicialização. Informe exatamente uma entre `AUTH_JWT_PUBLIC_KEY` (PEM SPKI) e `AUTH_JWKS_URL`.

## Imports

Os imports usam o campo `imports` do `package.json`, o equivalente do mapeamento PSR-4 do Composer: `#domain/author.ts` aponta para `src/domain/author.ts`, e `#tests/helpers.ts` para `tests/helpers.ts`. O Node e o `tsc` leem o mesmo mapa, então não há `../`. A extensão `.ts` é obrigatória, porque o Node só remove os tipos e não reescreve caminhos.

## Comandos

```bash
npm install
npm run migrate            # exige DATABASE_URL no ambiente
npm run seed               # exige SEED_ENABLED=true e APP_ENV local/development
npm start                  # HTTP em PORT (8020) e gRPC em GRPC_ADDRESS (0.0.0.0:50051)
npm run typecheck
TEST_DATABASE_URL=postgresql://... npm test
```

O `npm test` apaga e recria o schema do banco de `TEST_DATABASE_URL`; por segurança ele só aceita bancos cujo nome contém `test`.
