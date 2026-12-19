# Lesson 3: the `auth-service` (login, JWT and attempt limiting)

**Learning goal.** By the end you understand how a secure login is built, why the token uses a public and a private key, what "same answer for three errors" means, and how a login attempt limit was designed.

[Course index](../README.md) · Previous: [Lesson 2](02-architecture.md) · Next: [Lesson 4, author-service](04-author-service.md)

Code: [`services/auth-service`](../../../services/auth-service) · Plan: [`docs/auth-service/implementation-plan.md`](../../auth-service/implementation-plan.md)

---

## 1. The role

The `auth-service` answers one question: **who are you, and may you enter the backoffice?** It stores users and their passwords (hash only), performs the login and issues the JWT. It publishes the public key so others can validate the token. It knows nothing about authors or articles.

## 2. Requirements and decisions

| # | Decision | Reason recorded in the spec |
|---|---|---|
| D1 | FastAPI, PostgreSQL, SQLAlchemy 2 and Alembic | FastAPI was the team's choice; PostgreSQL was already the `content-service` database |
| D2 | JWT signed with **RS256** | it is the only algorithm the `content-service` middleware accepts, and it lets others validate with only the public key |
| D3 | one role per user (`admin` or `editor`), in the `roles` claim | it is what the `content-service` already reads; avoids modeling permissions nobody uses |
| D4 | no refresh token, no server-side logout, no user API | scope of the first delivery; the only user comes from the seed |
| D5 | token lasts 8 hours, configurable | without refresh, 1 h would force the editor to sign in again mid-work |
| D6 | replacing the Next.js mock comes later | keeps the delivery testable on its own |

Of these, D3, D5 and D6 are **implementation choices**, not requests from anyone. The spec says so explicitly.

## 3. The path of a login

```mermaid
sequenceDiagram
    participant C as Client
    participant API as api/auth.py
    participant L as LoginAttemptLimiter
    participant S as authenticate
    participant DB as PostgreSQL
    participant T as TokenService

    C->>API: POST /v1/auth/login
    API->>L: is the email blocked?
    alt blocked
        L-->>API: seconds remaining
        API-->>C: 429 + Retry-After
    else free
        API->>S: email and password
        S->>DB: lookup by lower of the email
        alt does not exist
            S->>S: spends the same time on a fake hash
            S-->>API: InvalidCredentialsError
        else exists
            S->>S: checks the password and then is_active
            S-->>API: user or InvalidCredentialsError
        end
        API->>L: records failure or resets the counter
        API->>T: issues the JWT
        API-->>C: 200 access_token and expires_in
    end
```

The layering follows the `app/` folder: `config` (environment variables), `database` and `models`, `security` (passwords, tokens, limiter), `services/authentication` (the rule), `api` (HTTP) and `main` (wires everything).

## 4. The concepts, one by one

### 4.1 Passwords: never in plain text, always with a slow hash

The service uses **Argon2id** (`argon2-cffi` library). A password hash is slow *on purpose*: if the database leaks, the attacker spends a lot of time testing each guess. `verify` returns `False` when the password does not match, instead of raising an exception, which avoids using exceptions as normal flow.

### 4.2 The same answer for three errors

Unknown email, wrong password and inactive user return **the same 401 response with the same message**. If the messages differed, an attacker could discover which emails have an account.

The message alone is not enough: **response time also leaks information**. For an unknown email the code computes a fake hash (`verify_dummy`) to spend the same time as a real login. For the same reason, the password is checked *before* looking at `is_active`.

### 4.3 RS256 and JWKS

With a shared secret (HS256), whoever validates the token could also create one. With **RS256**, only the `auth-service` has the private key, and the others receive the public one, which cannot forge anything. The `GET /.well-known/jwks.json` endpoint publishes that key, with `Cache-Control: public, max-age=300`. The token's `kid` is the SHA-256 of the public key, so a client can find the right key when there is more than one.

### 4.4 Configuration that fails early

A required variable that is missing, empty or equal to `CHANGE_ME` **prevents the service from starting**. The private key is read and validated at startup (it must be RSA with at least 2048 bits). Failing at startup turns a silent error, which would only appear at the first real login, into a visible error at deploy time.

### 4.5 Seed with a guard

The initial administrator user comes from a command (`python -m app.cli seed`). It only runs with `SEED_ENABLED=true` and `APP_ENV` equal to `local` or `development`, and running it again does not duplicate the user.

## 5. Closing questions Q1 and Q2

The spec left two questions open (Lesson 1). The answers:

**Q2, token lifetime:** stays at **8 hours**, configurable. Reassess when a refresh token exists.

**Q1, login attempt limit:**

| Decision | Reason |
|---|---|
| Limit **per email**, not per IP | the only client is the BFF, so every login comes from the same IP; a per-IP limit would lock out all editors at once |
| 5 failures in 15 minutes | tolerates a real person's typos and caps an online guess at 5 attempts per quarter hour per email |
| Counter **in memory** | simple and enough with one instance; the database is only justified with several |
| Check the limit **before** computing the hash | a blocked email costs no Argon2 work |
| Also applies to unknown emails | so a `429` never reveals whether the account exists |
| At most 10,000 emails tracked | prevents an attacker filling the counter with random emails from exhausting memory |
| `429` response with `Retry-After` | the HTTP standard for "try again in X seconds" |

**Accepted costs, recorded in the spec:**

- Whoever knows an editor's email can **lock them out on purpose** for 15 minutes (targeted denial of service).
- The counter disappears when the service restarts, and with several instances each one counts separately.
- Simultaneous requests may slip slightly past the limit, because checking and recording are not one atomic operation.

## 6. What went wrong (and what it taught)

| What happened | Lesson |
|---|---|
| Tests passed, but `alembic upgrade head` failed outside `pytest` with `No module named 'app'`. `pytest` set up the import path; the Alembic command did not | **A green test is not a working system.** The problem only showed up when running the real server |
| The 500 error handler returned the response and **did not log the exception** | every swallowed error must leave a trace in the log |
| The seed reported it had not created the user, although it did. `rowcount` is unreliable on an ORM-issued `INSERT`; it now uses `RETURNING` | check the premise before blaming the data |
| 404 and 405 messages came out in English | language consistency is also a requirement |

## 7. What was verified and what was not

**Verified:**

- 82 tests (`pytest`) against a real PostgreSQL, including the Alembic `downgrade base` and `upgrade head` cycle.
- Real server with `uvicorn`: health, JWKS, valid login, wrong password, unknown email, invalid JSON, email with capitals and spaces, and the `429` on the sixth attempt.
- The token was checked **outside Python, with OpenSSL**: valid signature, and `Verification failure` on a tampered token.

**Not verified:**

- The `content-service` PHP middleware accepting a real token issued by this service. The equivalence was shown only by OpenSSL.
- The attempt limit with **two instances** of the service.
- A `403` with a real token (the service only issues `admin` and `editor` roles; the `403` is covered by a test using a token signed inside the test).

## Exercises

1. In `authenticate`, delete the call to `verify_dummy` and run `pytest tests/test_login.py`. Which test fails and what does it protect?
2. Why does the limiter use the **normalized** email (lowercase, no spaces) as the key? What would an attacker do with an unnormalized key?
3. Decode the middle part of a token (it is base64url). What information do you see without the key? What stops you from changing `roles` to `admin`?
4. Propose how to move the counter to the database. What concurrency problems appear?
5. The per-email limit allows targeted denial of service. What mitigation would you add without giving up the limit?

More guided experiments are in the [reading guide](../../guia-de-leitura.md) (in Portuguese), Block A.

**Next lesson:** [the author-service](04-author-service.md).
