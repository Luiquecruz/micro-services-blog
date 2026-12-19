# Lesson 5: gRPC and the PHP client

**Learning goal.** By the end you understand what a gRPC contract is, how the Node server and the PHP client fit together, how a network failure is translated for the rest of the system, and what limits this implementation still has.

[Course index](../README.md) · Previous: [Lesson 4](04-author-service.md) · Next: [Lesson 6, web and BFF](06-web-bff.md)

Complete step-by-step for the PHP side, with real commands and outputs (in Portuguese): [`GUIA-GRPC-PHP.md`](../../../GUIA-GRPC-PHP.md). This lesson is the conceptual summary.

---

## 1. Why the `content-service` must talk to the `author-service`

Two spec rules depend on data the `content-service` **does not have**:

1. **Publishing** requires an eligible author (Lesson 1, FR4).
2. **Displaying** an article or a listing requires the author's name, slug and avatar, even for an inactive author (FR5).

Since the `content-service` stores only the `author_id` (Lesson 2), it must ask. The spec chose **gRPC** for this internal conversation.

> **About the "why gRPC".** The spec defines the protocol but does not discuss alternatives. The usual advantages of gRPC (a typed, generated contract, binary calls over HTTP/2, a deadline per call) are general knowledge and fit the problem. This is not a measured comparison between gRPC and HTTP/JSON in this project.

## 2. The contract: the `.proto` file

[`proto/author/v1/author.proto`](../../../proto/author/v1/author.proto) has three calls:

| Call | What it is for | Who uses it |
|---|---|---|
| `GetAuthorForPublication` | "may this author sign a publication?" | create, edit and publish rules for articles |
| `GetPublicAuthor` | public data of one author, **even if inactive** (`is_active=false`) | displaying an article |
| `BatchGetPublicAuthors` | public data of up to 100 authors at once | article listing, no N+1 |

Behavior rules live in the spec, not in the `.proto`: `NOT_FOUND` when the author does not exist, `INVALID_ARGUMENT` for an empty or malformed id or a batch above 100, and the batch **omits** unknown ids without failing the whole set.

The `.proto` is the single source of truth. From it the Node server classes are built (loaded at runtime) and the PHP *stubs* are generated (and committed in `services/content-service/generated/`). If the contract changes, you regenerate, and the two sides cannot diverge without the code complaining.

## 3. The server side (Node)

In [`src/grpc/server.ts`](../../../services/author-service/src/grpc/server.ts):

- Every call goes through a function that **checks the service token** in the metadata `authorization: Bearer <token>`. Both sides of the comparison go through SHA-256 before `timingSafeEqual`, to compare equal-length buffers in constant time.
- The token is required outside `local` and `development`.
- Errors become gRPC codes (`NOT_FOUND`, `INVALID_ARGUMENT`). Any unexpected error becomes `INTERNAL`, **without exposing the detail** to the caller.
- The gRPC wire format **has no `null`**: a missing bio travels as an empty string. This is a property of the protocol, with a consequence in the client (section 4).

## 4. The client side (PHP)

`GrpcAuthorServiceGateway` implements the `AuthorServiceGateway` interface. `ArticleService` depends on the interface and **does not know gRPC exists**; the driver (`stub` or `grpc`) is chosen by configuration. That is what allowed implementing the client without touching the publishing rules.

Every call goes through a single method that builds the token and the deadline and translates the result:

```mermaid
flowchart TD
    A["call"] --> B["metadata with the service token"]
    B --> C["deadline = AUTHOR_SERVICE_TIMEOUT_MS in microseconds"]
    C --> D["call and wait"]
    D --> E{"status"}
    E -- "OK" --> F["return the data"]
    E -- "NOT_FOUND" --> G["return null"]
    E -- "anything else" --> H["warning log and AuthorServiceUnavailableException"]
    H --> I["HTTP 503 problem+json"]
```

| Server response | The gateway returns | The HTTP client sees |
|---|---|---|
| `OK` | data converted into domain objects | normal response |
| `NOT_FOUND` | `null` | `422` "author not found" (when publishing) |
| `UNAVAILABLE`, `UNAUTHENTICATED`, `DEADLINE_EXCEEDED`, `INVALID_ARGUMENT`... | unavailability exception | `503` |

Two design choices:

- **`NOT_FOUND` becomes `null`** because "this author does not exist" is a business answer. Any other status means we **do not know** the answer, and inventing one would be worse than failing.
- **The empty string becomes `null`** on the way back (bio and avatar), because the domain object expects `?string`.

## 5. How it was proven

- 9 gateway unit tests with a fake client (no network): mapping, `''` to `null`, `NOT_FOUND`, batch keyed by id, empty batch with no call, batch above 100 refused before the call, failure becoming an exception, token and deadline sent, no header when there is no token.
- 1 feature test proving the `503` as `problem+json`.
- The `content-service` suite passes with 21 tests.
- The gateway was called **against the real `author-service`**: active author eligible, inactive not eligible, missing bio coming back `null`, unknown author coming back `null`, a batch of 3 ids returning 2.
- With a wrong token and with the server stopped, the call threw the exception and the log recorded codes `16` (`UNAUTHENTICATED`) and `14` (`UNAVAILABLE`), without writing the token.

## 6. A finding worth a lesson

When installing dependencies, `composer install` **failed on PHP 8.3**. `composer.json` declares `"php": "^8.3"`, but `composer.lock` pins `symfony/*` packages at version 8.2.2, which require PHP 8.4.1 or higher. That is, **the declared minimum does not match what the lock requires**. The implementation used PHP 8.4 and did not change `composer.json`; deciding the minimum is still an open decision.

The lesson goes beyond PHP: the lockfile is part of the version contract, and only running the install in a clean environment reveals the mismatch.

## 7. Limits of this implementation

| Limit | Consequence |
|---|---|
| The gRPC channel **does not use TLS** | the service token travels in plain text. Acceptable only on an internal development network |
| **No retry** | a transient network failure becomes `503` immediately |
| `INVALID_ARGUMENT` also becomes `503` | misleading: a malformed id should become `422` or `null`. It was not checked whether the routes already block non-UUID ids |
| The `503` also applies to **public reads** | when the `author-service` is down, the reader does not see the article. Degrading to "article without an author" would be more resilient, but it is a product decision |
| Publishing **end to end over HTTP**, with both real services, was not run | the two proofs (gateway against the real server, and `503` with a fake gateway) were done separately |
| The default driver is still `stub` | whoever configures nothing keeps fixed data |

## Exercises

1. Make the gateway throw an exception instead of returning `null` on `NOT_FOUND`. Which test fails? What would `ArticleService` do when publishing with an unknown author?
2. Add the field `string pronouns = 7;` to `PublicAuthor` in the `.proto` and regenerate the stubs. What changes in PHP? What happens to the Node server that does not know the field yet?
3. Why is a retry reasonable on `getPublicAuthor` but dangerous on a call that **changes** data?
4. Decide and justify: should the `503` on public reads become "article without an author"? Which spec rule would you consult?
5. Set the deadline to 200 ms and point at a port with no server. How long until the failure shows? Why does the gateway impose a 200 ms floor?

**Next lesson:** [the frontend and the BFF](06-web-bff.md).
