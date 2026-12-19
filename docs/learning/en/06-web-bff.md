# Lesson 6: the frontend, the BFF and the mock boundary

**Learning goal.** By the end you understand the BFF pattern, why the frontend was built before the services, how login moved from the mock to the real `auth-service`, and what a broken accessibility test taught.

[Course index](../README.md) · Previous: [Lesson 5](05-grpc-and-php-client.md) · Next: [Lesson 7, verification and next steps](07-verification-and-next-steps.md)

Code: [`apps/web`](../../../apps/web) · Decisions: [ADR-0001](../../adr/0001-frontend-nextjs-bff-and-mock-boundary.md) and [ADR-0002](../../adr/0002-editorial-design-system-motion-and-accessibility.md)

---

> **Provenance notice.** `apps/web` and the login integration with the `auth-service` (commit `63a4045`) were written by someone else on the team. This lesson relies on ADR-0001, which I read in the cited sections, and on a **partial** reading of the new code (the login route and the response-status handling). What I did myself in `apps/web` was small: standardizing imports and fixing an accessibility test (sections 5 and 6). Where something was not read or executed, the text says so.

## 1. What a BFF is

**BFF** (*Backend For Frontend*) is a server layer made to measure for the frontend. Here it lives inside Next.js itself, in the `src/app/api/admin/**` routes. The browser talks **only** to it, and it talks to the internal services.

| Without a BFF | With a BFF |
|---|---|
| the browser knows each service's URL | the browser knows a single origin |
| the token must live in the browser's JavaScript | the token stays in an `httpOnly` cookie that JavaScript cannot read |
| each service must accept browser calls (CORS, etc.) | services only accept server calls |
| joining data from two services is the browser's problem | the BFF joins (for example, counting articles per author, Lesson 2) |

## 2. Why build the frontend before the services

ADR-0001 explains: since the services would be built in stages, the frontend had to be **developed and tested end to end without depending on a ready database or API**. The solution was a **mock boundary**: the mocked state lives in `src/lib/mock-store.ts`, with deterministic fixtures (the same 4 author UUIDs as the spec), and pages only talk to that layer and to the BFF routes.

The stated benefit: **zero rework in the UI components** when the real services arrive, because only the data layer needs replacing. The ADR also records the price: the in-memory state resets with the process and **does not work for several instances**.

This pattern (build against a fake boundary and swap later) works when the boundary is faithful to the real contract. The risk is the mock drifting from the real service, and only a test against the real service reveals it.

## 3. Login stopped being a mock

Current state, according to commit `63a4045` and the `apps/web` `.env.example`:

```mermaid
sequenceDiagram
    actor Editor
    participant Route as route /api/admin/auth/login
    participant Core as auth-core
    participant Auth as auth-service

    Editor->>Route: email and password
    Route->>Route: validates the request body
    Route->>Core: authenticateWithAuthService
    Core->>Auth: POST /v1/auth/login
    Auth-->>Core: token or error
    alt error
        Core-->>Route: status and detail from the auth-service
        Route-->>Editor: problem+json with the same status
    else success
        Core-->>Route: token and expires_in
        Route-->>Editor: httpOnly cookie with the token
    end
```

What reading the code shows:

- The route validates the body (`400` for invalid JSON or missing fields) before calling the service.
- The session cookie is `httpOnly`, `sameSite: lax`, `secure` when the connection is HTTPS, with `maxAge` equal to the token's `expires_in`.
- For an `auth-service` error, the BFF passes on the **status** and the **`detail`** received; 5xx responses from the service become `503`.
- A BFF configuration error (missing variable) becomes `500` with a generic message, and the detail goes only to the server log.
- The `.env.example` provides for JWT validation by **JWKS** (default, at the `auth-service` URL) **or** by a local public key, mutually exclusive, plus mandatory `iss` and `aud` and a configurable timeout.

**Still mocked:** articles and authors. Connecting the BFF to the `author-service` and the `content-service` is Stage 4 of the spec.

**Consequence for the attempt limit (Lesson 3):** from reading the code, the `auth-service` `429` should reach the browser with the "too many attempts" message, but the `Retry-After` header is **not forwarded**. This is a reading, not an executed test.

## 4. Two error dialects, one format

Every HTTP error from the BFF comes out as `application/problem+json` (RFC 7807) through the `problemResponse()` function, the same format as the three services. For the frontend that means **a single error handler**, whatever the origin.

## 5. Imports: `@/` is Next.js's PSR-4

The project had imports like `./fixtures` next to `@/lib/http`. `tsconfig.json` defines `"paths": { "@/*": ["./src/*"] }`, the equivalent of Composer's PSR-4 mapping: a prefix points to a base directory. The 7 remaining `./` imports were standardized to `@/`. There is no `../` anywhere in the project.

A comparison that helps people coming from PHP:

| PHP (Composer) | Next.js (TypeScript) | Plain Node |
|---|---|---|
| `"Tera\\": "app/code/Tera/"` in `composer.json` | `"@/*": ["./src/*"]` in `tsconfig.json` | `"imports": {"#*": "./src/*"}` in `package.json` |

The surprising difference: the TypeScript alias only works for the editor and the *bundler* (Next). Plain Node **ignores** `paths`, which is why the `author-service` uses the `imports` field.

## 6. The broken accessibility test

The Playwright E2E had a test that hit the 30 s timeout, and it **already failed before any change of ours**. The investigation followed systematic debugging: root cause before any fix.

**Evidence.** The article page has a reading progress bar tied to scrolling through `animation-timeline: scroll(root)`. The test helper waited for `animation.finished` of **all** animations on the page. Listing animations per page:

- on the home page, all were `finished`, with `DocumentTimeline`;
- on the article page, `reading-progress-grow` was `running`, with `ScrollTimeline`.

**Hypothesis and test.** A scroll-driven animation only finishes when the scroll reaches the end. The helper scrolled back to the top before waiting. Measured: at the top, the bar's `finished` promise stayed pending for 500 ms; after scrolling to the bottom, it resolved.

**Fix.** The helper now waits only for `DocumentTimeline` animations. The E2E suite went from 6 of 7 to 7 of 7.

**Lesson.** The bug was in the test, not in the application. And a failure that "always existed" still has a cause: running the test with and without the change (6 failures out of 6, in both) showed the imports were not to blame.

## 7. What was verified and what was not

**Verified:** `tsc --noEmit` and `eslint` pass; the 5 `auth-core` unit tests pass; the E2E passed 7 of 7 before commit `63a4045`.

**Not verified:**

- The Playwright E2E **after** commit `63a4045`: it changed the configuration and variables (`TEST_ADMIN_*`, a fake authentication server) and was not rerun.
- Real login from the browser to the `auth-service` with both services up.
- Any part of Stage 4 (real authors and articles).
- The part of `auth-core` I did not read (JWT validation in the BFF).

## Exercises

1. List three things the BFF does that would be complicated if the browser called the services directly.
2. What is the risk of building against a mock? What test would you write to detect that the mock drifted from the real service?
3. Explain in two sentences why the token cookie is `httpOnly`. What could an XSS attack do if the token were in `localStorage`?
4. Run the E2E after commit `63a4045` and document the result. If it fails, follow the four phases of systematic debugging.
5. Find out whether the `429`'s `Retry-After` reaches the browser. If not, what would change in the BFF?

**Next lesson:** [verification and next steps](07-verification-and-next-steps.md).
