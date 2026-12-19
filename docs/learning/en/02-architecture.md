# Lesson 2: architecture and service boundaries

**Learning goal.** By the end you can explain why each service exists, who owns each piece of data, which way dependencies point, and what cost splitting into microservices brings.

[Course index](../README.md) · Previous: [Lesson 1](01-requirements.md) · Next: [Lesson 3, auth-service](03-auth-service.md)

---

## 1. An honest question first

Does this system need four separate applications? **Probably not.** A blog with authors fits a monolith well: one application, one database, no network between the pieces. Splitting into microservices has real costs:

| Cost | Example in this project |
|---|---|
| Network failure enters the design | the `content-service` must decide what to do when the `author-service` does not answer (`503`) |
| No `JOIN` across services | to list articles with the author's name, a batched gRPC call is needed |
| More things to start | three databases, four processes |
| Contracts to maintain | the `.proto` and the JWT format must stay identical on both sides |

The project README states the reason: it was made **to learn** how services separate, authenticate and talk to each other. That is a good reason. When someone proposes microservices in a real project, this lesson's question applies: *what problem does the split solve that a monolith does not?*

## 2. The pieces

| Piece | Role | Stack | Database |
|---|---|---|---|
| `apps/web` | public blog, backoffice and BFF | Next.js 16, React 19, TypeScript | none (mocked data for now) |
| `auth-service` | who are you? Issues the JWT | FastAPI | PostgreSQL (`users`) |
| `author-service` | owner of author data | Node + Fastify | PostgreSQL (`authors`) |
| `content-service` | articles; gRPC client of the `author-service` | Laravel 13 | PostgreSQL (`articles`) |

**BFF** means *Backend For Frontend*: a server, inside Next.js itself, that talks to the services on behalf of the browser. The browser never calls an internal service directly.

```mermaid
flowchart LR
    Browser["Browser"]
    BFF["apps/web<br/>Next.js + BFF"]
    Auth["auth-service"]
    Author["author-service"]
    Content["content-service"]

    Browser --> BFF
    BFF --> Auth
    BFF --> Author
    BFF --> Content
    Content -- "gRPC" --> Author
```

## 3. The most important rule: which way the arrows point

Look at the diagram. The only arrow between two domain services goes from the `content-service` to the `author-service`. **Never the other way.** This comes straight from the spec:

> the `author-service` does not query the database or the APIs of the `content-service`.

Why? Imagine the `author-service` also called the `content-service` (for example, to count an author's articles):

```mermaid
flowchart LR
    Content["content-service"] -- "needs the author" --> Author["author-service"]
    Author -- "needs the count" --> Content
```

Now the two depend on each other. If one goes down, the other goes down with it. If a deploy changes the contract, both must change at the same moment. And a timeout can turn into a loop of calls. The spec's solution is neat: when the backoffice wants to show "author X has 12 articles", **the BFF queries both services and joins the answers**. The job of joining sits at the edge, and the two services stay unaware of each other.

## 4. Who owns what

| Data | Owner | Who else sees it | How |
|---|---|---|---|
| User and password | `auth-service` | nobody | never leaves the service |
| JWT public key | `auth-service` | everyone | JWKS endpoint or environment variable |
| Author profile | `author-service` | `content-service`, BFF | gRPC and HTTP |
| `author_id` on the article | `content-service` | n/a | just the identifier, no copy of the profile |
| Article | `content-service` | BFF | HTTP |

Note that the `content-service` stores **only the `author_id`**, not a copy of the name. That avoids duplicated data that goes stale, and the price is one call to the `author-service` whenever the name must be shown. The batched call (`BatchGetPublicAuthors`, up to 100 ids) exists so this price does not become one call per article, the so-called N+1 problem.

## 5. Two contracts hold everything together

Since the services share neither code nor database, what binds them are **contracts**:

1. **The RS256 JWT.** The `auth-service` signs with the private key. Whoever receives the token validates it with the public key, without calling the `auth-service`. The agreed claims are `iss=auth-service`, `aud=backoffice`, `sub`, `roles`, `scope` and `exp`. Details in [Lesson 3](03-auth-service.md).
2. **The `proto/author/v1/author.proto` file.** It defines the three gRPC calls and the messages. Details in [Lesson 5](05-grpc-and-php-client.md).

Changing either one is a change that crosses services. That is why they live in visible places (the `.proto` in the `proto/` folder, the JWT format in the spec table) and not hidden inside one service.

## 6. Stack choice: Bun or Fastify?

The `author-service` would be in Node. A question came up during the project: use **Bun** or **Node with Fastify**, considering gRPC communication between services.

The decision was **Node + Fastify**. The reasons raised in the conversation:

- The gRPC path on Bun was not yet proven for what the project needed.
- Bun's `node:http2` layer passed only about 94% of Node's tests, according to the research done at the time.
- Node has `@grpc/grpc-js`, the official library, in wide use.

> **Limit of what we know.** Those figures and the assessment of Bun come from research done during the conversation. Nobody ran a test comparing the two in this project, and Bun's situation may have changed. What is recorded is the *decision*, and the reason is sensible, but it is not a measurement.

## 7. Recording decisions: ADRs

An **ADR** (*Architecture Decision Record*) is a short document recording a decision, its context and its consequences. The project has two in [`docs/adr/`](../../adr/):

- **ADR-0001:** frontend architecture, BFF boundary and isolated mock.
- **ADR-0002:** editorial design system, motion and accessibility.

A useful part of ADR-0001 is "Accepted limitations": the mocked state resets with the process and is not suitable for several instances. **Recording what you accepted to lose** matters as much as recording what you decided.

## 8. The staged plan

The spec splits the build into stages, each with a verifiable **acceptance criterion**:

```mermaid
flowchart TD
    E0["Stage 0<br/>auth-service"]
    E1["Stage 1<br/>author-service domain and database"]
    E2["Stage 2<br/>author-service HTTP API"]
    E3["Stage 3<br/>gRPC and content-service"]
    E4["Stage 4<br/>Next.js backoffice"]
    E5["Stage 5<br/>optional evolutions"]
    E0 --> E2
    E1 --> E2
    E2 --> E3
    E3 --> E4
    E4 --> E5
```

Why this order? The `author-service` must validate a JWT, so the `auth-service` comes first (or at least its contract). gRPC only makes sense with the `author-service` ready. The backoffice comes last because it consumes everything. One detail of the project: the frontend was built **before** the services, with mocked data and a clear boundary (ADR-0001), precisely so it could be tested without waiting for the backends.

State of the stages today, according to the spec and what was executed:

| Stage | State |
|---|---|
| 0, auth-service | done, with tests and a real run |
| 1 and 2, author-service (domain, database, HTTP) | done, with tests and a real run |
| 3, gRPC and `content-service` | server and PHP client done, and each service has its own seed; the local orchestrator command (Makefile or Compose) does not exist |
| 4, real backoffice | **partial**: login uses the `auth-service`; authors and articles are still mocked |
| 5, evolutions | not started |

## Exercises

1. Draw the dependency diagram if the `author-service` had to count each author's articles. Which three problems appear?
2. The `content-service` stores only the `author_id`. List one advantage and one disadvantage of **copying the author's name** into the article.
3. Give an example, outside this project, of two services that would form a cycle if linked directly. How would a BFF solve it?
4. Write a ten-line ADR for a decision in this course (for example, "one database per service").

**Next lesson:** [the auth-service](03-auth-service.md).
