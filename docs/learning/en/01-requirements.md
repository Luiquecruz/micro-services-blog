# Lesson 1: from problem to requirements

**Learning goal.** By the end you can tell a *requirement* (what the system must do or guarantee) from a *design decision* (how we will do it), and you can turn a specification text into a list that can be tested.

[Course index](../README.md) · Next: [Lesson 2, architecture](02-architecture.md)

> The course is written in Portuguese first. This English version follows the same structure. The specification quoted here, [`spec/spec.md`](../../../spec/spec.md), is in Portuguese; quotes are translated.

---

## 1. The problem

An editorial blog has articles. Each article is signed by an **author**. The person who writes and publishes in the system is a backoffice **user**. The starting point of the project is the specification, which opens like this:

> Allow authenticated backoffice users to register and manage author profiles. When creating or editing an article, the user can pick any eligible author. The author does not need an account in the system.

Look at the last sentence. It already carries an important requirement: **user and author are different concepts**. A fast reader might treat them as the same thing, which would lead to a one-table system where every author has a password. The spec rules that out, and much of the service design follows from that sentence.

## 2. How to read a specification

A simple technique: walk through the text and, for each sentence, ask **what must be true for this sentence to be fulfilled?** Each answer becomes a table row. Here is the result for the spec's business rules.

### Functional requirements (what the system does)

| # | Requirement | Where it comes from |
|---|---|---|
| FR1 | Only an authenticated user reaches the backoffice | "Authentication and authorization" section |
| FR2 | Create, edit, activate and deactivate authors | "Backoffice" section |
| FR3 | There is no permanent deletion of authors | "Eligibility and lifecycle" |
| FR4 | Only an `active` author can be chosen to publish | "Eligibility and lifecycle" |
| FR5 | An already published article keeps the author's name and avatar even if the author is deactivated, but without a link to the profile | "Rules for inactive authors" |
| FR6 | A draft may have no author, or an author deactivated later, but cannot be published that way | "Rules for inactive authors" |
| FR7 | The public profile `/authors/{slug}` of an inactive author answers `404` | "Rules for inactive authors" |
| FR8 | `slug` is unique ignoring case, lowercase, matching `^[a-z0-9]+(?:-[a-z0-9]+)*$` | "Author fields" |
| FR9 | Changing the `slug` is allowed; the old slug becomes `404`, with no redirect | "Changing the `slug`" |

### Quality requirements (how the system behaves)

The spec rarely says "quality" outright. These show up in phrases like "does not read the database" or "must stop the process immediately". The ones the spec states:

| # | Quality requirement | Phrase in the spec |
|---|---|---|
| QR1 | **Data independence:** each service only touches its own database | "does not read the `author-service` database directly" |
| QR2 | **No cyclic dependency** between services | "the `author-service` does not query [...] the `content-service`" |
| QR3 | **Secret safety:** no credentials in code; missing configuration prevents startup | "Secret management" |
| QR4 | **Token validation without querying another database** | "without querying the `auth-service` database" |
| QR5 | **Standard errors** as `application/problem+json` | "Error response pattern" |
| QR6 | **Repeatable seeds**, with an environment guard | "Initial data seed" |
| QR7 | **Time limit** on internal calls, between 1 s and 2 s | "Recommended timeout on the caller" |

> **Mind what is inference.** This table is a reading of the text. Calling something a "quality requirement" is our classification; the spec only gives the sentences. If someone disagrees with a classification, discuss the sentence, which is the data.

## 3. A requirement is not a decision

This is the most useful distinction in the lesson. Compare:

| Requirement | Decision that meets it |
|---|---|
| QR4: validate the token without querying another database | Sign the JWT with **RS256** and publish the public key (JWKS) |
| QR1: each service with its own database | One PostgreSQL per service |
| QR7: time limit of 1 to 2 s | `AUTHOR_SERVICE_TIMEOUT_MS=1500` in the `content-service` |

The requirement says **what**. The decision says **how**, and there is almost always more than one option. The `auth-service` spec is honest about this: after its decisions table it notes that "D3, D5 and D6 are implementation choices, not user requests". That is a good practice: mark which decisions someone asked for and which were the implementer's choices, so the next person knows what can be reopened without asking permission.

## 4. Open questions

A specification is never complete. The job of requirements gathering is to **find what was left unanswered** and write it down. In this project two questions stayed in the spec until the end:

- **Q1:** does login limit attempts? Per email, per IP, in memory or in the database?
- **Q2:** is a token lifetime of 8 hours acceptable?

They were closed later, with the decision and reason recorded in the spec (see [Lesson 3](03-auth-service.md)). The point of method: **a question with no owner becomes a decision made by accident**. Recording it as "Q1" and closing it explicitly avoids that.

An answer can also change the original proposal. Q1 started as "per email and IP". While analyzing the design, the per-IP limit was dropped: the only client of the `auth-service` is the BFF, so every login arrives from the same IP, and a per-IP limit would lock out all editors at once. The question produced more than the answer it asked for.

## 5. Constraints that came from people

Not everything is derived from the text. Some choices came from the people in charge of the project:

- The `author-service` would be in **Node**. Between Bun and Fastify, the decision was **Node + Fastify** (see [Lesson 2](02-architecture.md)).
- The `auth-service` would be **FastAPI**.
- The project's stated goal is to **learn** how services separate, authenticate and talk to each other, and not only to deliver code.

The last item is a requirement about the *process*: it explains why the repository's documentation exists and why some tests break the code on purpose.

## 6. From requirement to test

A requirement is only useful if it can be checked. The column almost everyone forgets is **how we know it was met**:

| Requirement | How to verify | Where |
|---|---|---|
| FR8: slug unique ignoring case | Create `EVA-LIMA` when `eva-lima` exists and get `409` | `author-service` test and real run |
| FR7: inactive author gives `404` on the public profile | `GET /v1/authors/{slug}` for an inactive author | `author-service` `http-public` tests |
| FR4: only an active author publishes | the gateway returns `eligible_for_publication=false` and the `content-service` refuses | gateway test and `ArticleService` |
| QR3: missing configuration prevents startup | start without `DATABASE_URL` and see the failure | `auth-service` `tests/test_config.py` |

The spec formalizes this in the **acceptance criteria** of each stage (see Lesson 2). A good criterion has the shape "command plus expected output", not "it works".

## Exercises

1. Take the spec sentence "Any authenticated user authorized to access the backoffice can manage authors". What security requirement does it create? What open question does it leave (for example, is there a difference between `admin` and `editor` here)?
2. Imagine the product asks for **comments** on articles. Write three functional and three quality requirements. For each, say whether it is a requirement or a decision.
3. Reread the table in section 3 and invent an alternative decision for QR4 (without JWT). What cost does it bring?
4. Pick a spec requirement that has **no** clear way to be verified. Rewrite it so it is testable.

**Next lesson:** [architecture and service boundaries](02-architecture.md).
