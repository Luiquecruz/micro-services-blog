# Lesson 4: the `author-service` (domain, database and HTTP API)

**Learning goal.** By the end you understand how a registry's business rules become layered code, why the database repeats the code's validations, what a `PATCH` with `null` is, and how a concurrent operation is protected.

[Course index](../README.md) · Previous: [Lesson 3](03-auth-service.md) · Next: [Lesson 5, gRPC and PHP client](05-grpc-and-php-client.md)

Code: [`services/author-service`](../../../services/author-service) · Plan: [`docs/author-service/implementation-plan.md`](../../author-service/implementation-plan.md)

---

## 1. The role

The `author-service` is the **source of truth for authors**. It registers, edits, activates and deactivates, and answers two audiences: the backoffice, over HTTP with a JWT, and the `content-service`, over gRPC (Lesson 5). Following the rules of Lesson 1, it never calls the `content-service`.

## 2. From business rules to code

The spec's field table (Lesson 1, FR8 and neighbors) becomes three things, **all with the same rule**:

| Spec rule | In code (`zod`) | In the database (`CHECK`) |
|---|---|---|
| `name` between 2 and 120 characters | `src/domain/author.ts` | `migrations/1_create_authors_table.sql` |
| `slug` lowercase, pattern `^[a-z0-9]+(?:-[a-z0-9]+)*$` | same | same |
| `avatar_url` only `https://` | same | same |
| `status` only `active` or `inactive` | same | same |
| `slug` unique ignoring case | check in the repository | unique index `authors_slug_unique` |

**Why repeat it in the database?** Defense in depth. Code validation gives users good messages. The `CHECK` guarantees that **no other path** (a script, a seed, a bug) writes invalid data. And uniqueness is something only the database can guarantee atomically: two simultaneous requests may both think the slug is free, and only the unique index decides who wins.

## 3. The layers

```mermaid
flowchart TD
    Main["main.ts<br/>wires everything"]
    Http["http/app.ts<br/>routes, jwt, problem+json"]
    Grpc["grpc/server.ts<br/>3 calls"]
    Service["service/author-service.ts<br/>use-case rules"]
    Repo["repository/author-repository.ts<br/>SQL"]
    Domain["domain/author.ts and errors.ts<br/>zod validation and errors"]
    DB[("PostgreSQL")]

    Main --> Http
    Main --> Grpc
    Http --> Service
    Grpc --> Repo
    Service --> Repo
    Service --> Domain
    Http --> Domain
    Repo --> DB
```

| Layer | Responsibility | Does not do |
|---|---|---|
| `domain` | validate and normalize input; define domain errors | touch the database or HTTP |
| `repository` | SQL and transactions | decide business rules |
| `service` | orchestrate use cases | know about HTTP |
| `http` | routes, authentication, translating errors into responses | SQL |
| `grpc` | the three internal calls | new business rules |

A practical rule: if a function mixes SQL and the HTTP response format, it is in the wrong layer.

## 4. Points that deserve attention

### 4.1 `PATCH`: absent is different from `null`

In a `PATCH`, an **absent field** means "do not touch" and a **`null` field** means "erase". The pattern is called *JSON Merge Patch* (RFC 7396). For `bio` and `avatar_url` (which accept `null`), `{}` changes nothing and `{ "bio": null }` clears the field. The code tells them apart with `!== undefined`, not with "is falsy". `name` and `slug`, on the other hand, do not accept `null`.

`PATCH` also rejects fields it cannot change (`id`, `status`) with `422`, because the schema uses `strictObject`, which refuses unknown keys. `status` changes only through the `/activate` and `/deactivate` endpoints.

### 4.2 Idempotency

Activating an already active author returns `200`, with no error and **without changing `updated_at`**. The operation uses `WHERE status <> $2`, so the `UPDATE` only happens when something changes. `PATCH` also compares with the current state and only writes if there is a difference. Repeating a call, common on unstable networks, has no side effect.

### 4.3 Concurrency in `PATCH`

`update` opens a transaction, runs `SELECT ... FOR UPDATE` (locks the row), computes the difference and writes. Without that lock, two simultaneous `PATCH` calls would read the same state and the last one could silently overwrite the other's change.

> **Known gap.** The lock is in the code, but **there is no concurrency test for `PATCH`**. What was tested concurrently is creation: two simultaneous `POST` calls with the same slug, where the unique index decides the winner.

### 4.4 Search with `ILIKE`

Text typed by the user goes into an `ILIKE '%...%'`. The characters `%`, `_` and `\` have special meaning in that pattern, so they are escaped first (`escapeLikePattern`). Without it, searching for `%` would return every author. This is the "text" version of an injection: **the SQL is parameterized, but the `LIKE` pattern also needs care**.

### 4.5 JWT authentication

Validation uses the `jose` library with the algorithm **fixed to RS256**. The server decides the algorithm, never the token header. If the code accepted the `alg` declared by the token, an attacker could sign with HS256 using the **public key** (which is public) as the secret. A test covers exactly this. The key comes from a variable holding the public key, or from a JWKS URL, and **exactly one of the two** must be configured.

The `/v1/admin/authors` endpoints require a token; `GET /v1/authors/{slug}` is public and answers `404` for an inactive author (FR7).

### 4.6 TypeScript with no build step

Node 26 runs `.ts` directly, stripping only the type annotations. It **does not check types**: that is the job of `tsc`, run separately (`npm run typecheck`). Because Node only strips types, the project forbids syntax that generates code (`enum`, parameters with modifiers) and requires the `.ts` extension in imports.

### 4.7 Imports without `../`

Imports use the `package.json` `imports` field: `#domain/author.ts` points to `src/domain/author.ts`, and `#tests/helpers.ts` to `tests/helpers.ts`. It is the Node equivalent of PHP's PSR-4 mapping. Node and `tsc` read the same map.

## 5. What went wrong (and what it taught)

| What happened | Lesson |
|---|---|
| Three repository tests failed because of **errors in the test data**: 1-character names and a slug with `_`. The database refused them, correctly | when a `CHECK` fails, first see whether the test data is wrong. The database was right |
| Removing the `slug = lower(slug)` line from the `CHECK` for an experiment made **no test fail** | the rule was redundant with the regex, which already only accepts lowercase. A green test only proves what it actually exercises, and duplicated rules go unnoticed |
| To restore a file after an experiment I used `git checkout`. It returned the file to the **committed** version and undid the import conversion that was not yet committed | careful: restoring with git also discards legitimate uncommitted changes. Check what you will lose |

## 6. What was verified and what was not

**Verified:**

- 77 tests (`node:test`) against a real PostgreSQL, and a clean `tsc --noEmit`.
- Real server with a JWT issued by the real `auth-service`, in both validation modes (public key and JWKS).
- `401` without a token and with a tampered token, `201` on create, `409` on the duplicate slug `EVA-LIMA`, `PATCH {"bio": null}` clearing the field, `PATCH` with `status` giving `422`, invalid JSON and `page_size=0` giving `400`, public profile `200` when active and `404` when inactive, activate and deactivate idempotent.
- A repeated seed does not duplicate and is blocked in production.

**Not verified:**

- A `403` with a real `auth-service` token.
- `PATCH` concurrency (item 4.3).
- Load and performance.
- Running in a container.

## Exercises

1. Delete the `CHECK` line that enforces the slug format and run `npm test`. Which test fails? Which slugs are no longer blocked?
2. In `escapeLikePattern`, return the value unchanged. Which test fails, and why does searching for `%` now return everyone?
3. Write a test that fires two simultaneous `PATCH` calls on the same author, on different fields. Does the final result contain both changes? How does that depend on `FOR UPDATE`?
4. Explain in your own words the difference between `{}` and `{ "bio": null }` in a `PATCH`.
5. Why is `status` not accepted in `PATCH`? What problem would a single "save everything" endpoint bring to idempotency?

More experiments are in the [reading guide](../../guia-de-leitura.md) (in Portuguese), Block B.

**Next lesson:** [gRPC and the PHP client](05-grpc-and-php-client.md).
