# Lesson 7: how to know it works, and what is missing

**Learning goal.** By the end you can tell "the test passed" from "the system works", you know the verification techniques used in this project, and you can read the real state of the work: what is proven, what is not and what comes next.

[Course index](../README.md) · Previous: [Lesson 6](06-web-bff.md)

---

## 1. A green test is not a working system

The most expensive mistake in this build was small. The `auth-service`'s 66 tests passed, but `alembic upgrade head` **failed** outside `pytest` (`No module named 'app'`). `pytest` injected the import path, and the Alembic command did not. Login returned `500` on a real server. Only running the service for real revealed it.

The lesson repeats in other forms in this project. Each row below is a technique that catches a different kind of error.

## 2. The techniques used

| Technique | What it catches | Example in this project |
|---|---|---|
| **Automated tests against a real PostgreSQL** | business rules, `CHECK`, unique index | the 82, 77 and 21 service tests; the `CHECK` rejected invalid data from the tests themselves |
| **Running the real process** | configuration, environment and migration errors | the real `uvicorn` revealed the broken `alembic` and the 500 with no log |
| **A client outside the code** | client/server divergence | a gRPC client outside the tests queried the Node server; later the PHP gateway did the same |
| **Verifying with another tool** | errors the code itself cannot see | the JWT signature checked by OpenSSL, not by the same library that produced it |
| **Negative control** | a test that passes while protecting nothing | breaking the `''` to `null` mapping on purpose and seeing the right test fail |
| **Running without and with the change** | blaming the wrong culprit | the accessibility test failed 6 of 6 times in both versions, so the imports were innocent |
| **Reading the log, not only the result** | silent failure | the gateway log with gRPC codes 16 and 14 |

### The negative control deserves emphasis

A test is only useful if it **fails when the thing it protects breaks**. The most direct way to know: break the thing. Two results from this project:

- When the fake-hash call was removed from login, a test failed, so it really does protect against the timing difference.
- When the `slug = lower(slug)` line was removed from the `CHECK`, **no test failed**, because the regex already covered it. That exposed a redundant rule, not a weak test, but only the deliberate break revealed it.

## 3. The map of what is proven

A consolidated summary, without rounding up:

| Area | Proven | Not proven |
|---|---|---|
| `auth-service` | 82 tests; real server; token checked with OpenSSL; `429` on the real server | PHP middleware with a real token; limit with several instances; `403` with a real token |
| `author-service` | 77 tests; real server with a real JWT (two modes); external gRPC client | `PATCH` concurrency; load; container |
| `content-service` | 21 tests; gateway called against the real server; `503` tested | publishing **end to end over HTTP** with both real services; running against PostgreSQL (tests use in-memory SQLite) |
| `apps/web` | `tsc`, `eslint`, 5 `auth-core` tests; E2E 7 of 7 **before** commit `63a4045` | E2E after that commit; real login browser to `auth-service`; Stage 4 |
| Overall | n/a | CI (does not exist); Docker Compose (does not exist); TLS on gRPC |

## 4. Documentation drift

A recurring and silent problem: **documentation goes stale** as soon as the code changes. During this work, the README, the spec and the reading guide at times said, after changes, that "the PHP gRPC client does not exist", that "login does not limit attempts" and that "`apps/web` uses mocked authentication". All three sentences had been true and stopped being so.

Good practices that helped:

- Having an "Implementation state" section in the spec, with **verified** and **not verified** side by side.
- Searching with `grep` for old claims ("not yet", "mocked", "to be built") after each relevant change.
- Preferring sentences that name what was measured ("82 tests") over adjectives ("well tested").

## 5. What is missing, in order of value

| # | Item | Why | Size |
|---|---|---|---|
| 1 | **Stage 4:** connect the BFF to the `author-service` and the `content-service` | it is what is missing for the product to work end to end | large |
| 2 | An **end-to-end article publishing** test with both real services | closes the gap between the two partial gRPC proofs | medium |
| 3 | **Docker Compose** with the three databases and the services | today each service starts by hand; Compose would also allow testing in containers | medium |
| 4 | **CI** that runs the four suites | nothing runs automatically today | medium |
| 5 | **TLS or mTLS** on gRPC | the service token travels in plain text | medium |
| 6 | Treat gRPC `INVALID_ARGUMENT` as an input error, not as `503` | the current response is misleading | small |
| 7 | Decide the PHP minimum (`^8.3` or `^8.4`) | `composer.lock` already requires 8.4.1 or higher | small |
| 8 | Decide whether public reads **degrade** instead of returning `503` | resilience against the `author-service` going down | product decision |
| 9 | A database-backed login counter, if there are several instances | the in-memory counter is not shared | small to medium |
| 10 | Refresh token and server-side logout | a leaked token is valid for up to 8 h | large |

Items 6 and 7 are nearly free and worth doing soon. Items 8 and 10 depend on a product decision, not only on code.

## 6. How to keep learning

One way to cement the content is to do the missing work, **starting with the test**:

1. Write the publishing E2E test (item 2 above) before any new code. It will fail in an informative way.
2. Make it pass by starting the two real services.
3. Break something on purpose to confirm the test protects it.
4. Update the spec: move the item from "not verified" to "verified", with the date.

## Exercises

1. Pick one row of the table in section 3 and write the test or run that would move it from "not proven" to "proven". What would you need to start?
2. Think of an error that **none** of the section 2 techniques would catch. What new technique would?
3. Find a documentation claim in the repository that you think went stale. How would you verify it?
4. Take item 6 of section 5 and implement the change, starting with a failing test.

**End of the course.** Back to the [index](../README.md) or the [project README](../../../README.md).
