# auth-service Implementation Plan

> **For agentic workers:** execute inline, task by task (project rule: no implementer subagents). Steps use checkbox (`- [ ]`) syntax. No commits unless the user asks.

**Goal:** Entregar o `auth-service` (FastAPI) com login, JWT RS256, JWKS, health e seed do admin, conforme o contrato do spec.

**Architecture:** App factory `create_app(settings)` com rotas finas, uma camada de serviço (`authenticate`) e dois componentes de segurança isolados (`PasswordHasher`, `TokenService`). SQLAlchemy 2 síncrono sobre PostgreSQL (driver `psycopg` 3), migrations Alembic, erros em `application/problem+json`.

**Tech Stack (versões instaladas e verificadas em 2026-12-16, Python 3.14.6):** fastapi 0.168.1, uvicorn 0.58.0, SQLAlchemy 2.1.10, psycopg 3.3.10, alembic 1.20.1, argon2-cffi 25.1.0, PyJWT 2.15.1, cryptography 51.0.1, pydantic 2.14.4, pydantic-settings 2.16.4, email-validator 2.4.0, pytest 9.2.0, httpx 0.29.0.

**Spec:** `spec/spec.md`, seção "Auth Service" e "Etapa 0".

## Global Constraints

- `alg = RS256`; `iss = AUTH_JWT_ISSUER` (padrão `auth-service`); `aud = AUTH_JWT_AUDIENCE` (padrão `backoffice`); `roles = [role]`; `scope = "backoffice"`; `exp = iat + AUTH_ACCESS_TOKEN_TTL_SECONDS` (padrão `28800`).
- Variáveis obrigatórias ausentes, vazias ou `CHANGE_ME` encerram a inicialização: `DATABASE_URL`, `AUTH_JWT_PRIVATE_KEY` (RSA >= 2048 bits), `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE`, `APP_ENV`.
- Nenhuma senha, hash, token ou chave em código, testes versionados, `.env.example` ou Compose. Chaves e senhas de teste são geradas em tempo de execução.
- Login: 401 com a mesma mensagem para e-mail inexistente, senha errada e usuário inativo; hash fictício quando o e-mail não existe; senha vazia ou acima de 1024 caracteres é 422.
- Erros em `application/problem+json` com `type`, `title`, `status`, `detail`.
- Seed: exige `SEED_ENABLED=true` e `APP_ENV` em `local` ou `development`; idempotente por e-mail.
- Type hints em tudo; nomes em inglês; sem comentários que repitam o código.

## Review Focus

1. Corpo JSON malformado deve dar 400 (o FastAPI responde 422 por padrão) — Task 4.
2. E-mail com maiúsculas e espaços nas pontas deve autenticar o mesmo usuário — Task 4.
3. Senha de 1025 caracteres deve ser rejeitada com 422 antes de calcular o hash — Task 4.
4. `n` e `e` do JWKS em base64url sem padding, e `kid` do token igual ao do JWKS — Tasks 3 e 5.
5. Seed rodado duas vezes seguidas não duplica nem falha, e não sobrescreve a senha de um usuário existente — Task 6.

## File Structure

```
services/auth-service/
  pyproject.toml            deps e config do pytest
  .env.example              placeholders CHANGE_ME
  .gitignore                .venv, .env, __pycache__
  alembic.ini
  migrations/env.py         lê DATABASE_URL do ambiente
  migrations/versions/0001_create_users_table.py
  app/config.py             Settings + load_settings()
  app/database.py           engine, SessionFactory, get_session
  app/models.py             Base, UserRole, User
  app/security/passwords.py PasswordHasher
  app/security/tokens.py    TokenService
  app/services/authentication.py  authenticate(), InvalidCredentialsError
  app/schemas.py            LoginRequest, TokenResponse
  app/api/errors.py         handlers problem+json
  app/api/auth.py, jwks.py, health.py
  app/main.py               create_app()
  app/cli.py                seed
  tests/                    conftest + um arquivo por task
```

---

### Task 1: Scaffold e configuração fail-fast

**Files:** Create `pyproject.toml`, `.env.example`, `.gitignore`, `app/__init__.py`, `app/config.py`; Test `tests/test_config.py`.

**Interfaces:**
- Produces: `Settings` (campos `database_url`, `jwt_private_key`, `jwt_issuer`, `jwt_audience`, `access_token_ttl_seconds: int`, `app_env`); `load_settings(environ: Mapping[str, str] | None = None) -> Settings`; `ConfigurationError(Exception)`.

- [ ] **Step 1:** Escrever `tests/test_config.py`: `test_missing_variable_raises_configuration_error` (parametrizado nas 5 obrigatórias), `test_placeholder_value_raises` (`CHANGE_ME`), `test_blank_value_raises`, `test_weak_rsa_key_raises` (chave de 1024 bits gerada no teste), `test_defaults_ttl_to_28800`.
- [ ] **Step 2:** `pytest tests/test_config.py -v` → FAIL (módulo inexistente).
- [ ] **Step 3:** Implementar `load_settings` validando cada variável e carregando a chave com `cryptography` para checar o tamanho.
- [ ] **Step 4:** `pytest tests/test_config.py -v` → PASS.

### Task 2: Modelo `User`, migration e sessão

**Files:** Create `app/database.py`, `app/models.py`, `alembic.ini`, `migrations/env.py`, `migrations/versions/0001_create_users_table.py`; Test `tests/conftest.py`, `tests/test_models.py`.

**Interfaces:**
- Consumes: `Settings.database_url`.
- Produces: `class UserRole(str, Enum): admin, editor`; `class User(Base)` com `id: UUID`, `email: str`, `password_hash: str`, `role: UserRole`, `is_active: bool`, `created_at`, `updated_at`; `create_session_factory(database_url: str) -> sessionmaker[Session]`; `get_session()` (dependência FastAPI).
- Banco de teste: Postgres em `TEST_DATABASE_URL` (container local na porta 5433). `conftest.py` roda `alembic upgrade head` uma vez e limpa `users` entre testes.

- [ ] **Step 1:** `test_models.py`: `test_email_unique_case_insensitive` (inserir `A@x.com` e `a@x.com` → `IntegrityError`), `test_role_rejects_unknown_value`, `test_defaults_is_active_true`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Migration cria `users` com índice único em `lower(email)` e enum de papel; `User.id` com default `uuid4`.
- [ ] **Step 4:** Rodar → PASS. Verificar também `alembic downgrade base && alembic upgrade head` sem erro.

### Task 3: PasswordHasher e TokenService

**Files:** Create `app/security/passwords.py`, `app/security/tokens.py`; Test `tests/test_passwords.py`, `tests/test_tokens.py`.

**Interfaces:**
- Produces: `PasswordHasher.hash(password: str) -> str` (Argon2id); `PasswordHasher.verify(password_hash: str, password: str) -> bool`; `PasswordHasher.verify_dummy(password: str) -> None`; `TokenService(settings: Settings)`; `TokenService.issue(user: User) -> IssuedToken` (`access_token: str`, `expires_in: int`); `TokenService.jwks() -> dict`.

- [ ] **Step 1:** `test_tokens.py`: token verificado com a chave extraída do `jwks()` (`jwt.PyJWK`) tem `iss`, `aud`, `sub == str(user.id)`, `roles == ["admin"]`, `scope == "backoffice"`, `exp - iat == ttl`, `jti` único entre duas emissões; header com `alg=RS256` e `kid` igual ao do JWKS; `jwks()` com `kty=RSA`, `use=sig`, `alg=RS256` e `n`/`e` sem `=`. `test_passwords.py`: `verify` true/false, hash começa com `$argon2id$`, `verify_dummy` não levanta.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** `kid` = SHA-256 do DER da chave pública, em base64url; `verify` devolve `False` em `VerifyMismatchError`/`InvalidHashError`.
- [ ] **Step 4:** Rodar → PASS.

### Task 4: Login

**Files:** Create `app/schemas.py`, `app/services/authentication.py`, `app/api/errors.py`, `app/api/auth.py`, `app/main.py`; Test `tests/test_login.py`.

**Interfaces:**
- Consumes: `PasswordHasher`, `TokenService`, `get_session`.
- Produces: `authenticate(session: Session, hasher: PasswordHasher, email: str, password: str) -> User` (levanta `InvalidCredentialsError`); `create_app(settings: Settings | None = None) -> FastAPI`; `POST /v1/auth/login` → `TokenResponse(access_token, token_type="Bearer", expires_in)`.

- [ ] **Step 1:** `test_login.py`: `test_valid_login_returns_bearer_token`, `test_email_is_case_and_whitespace_insensitive`, `test_wrong_password_401`, `test_unknown_email_401`, `test_inactive_user_401`, `test_all_401_responses_have_identical_body`, `test_unknown_email_still_runs_hash` (espiona `verify_dummy`), `test_malformed_json_400`, `test_invalid_email_format_422`, `test_empty_password_422`, `test_password_over_1024_chars_422`, `test_error_content_type_is_problem_json`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Handler de `RequestValidationError` devolve 400 quando o erro é `json_invalid`, senão 422; `LoginRequest.password` com `max_length=1024`, `min_length=1`; e-mail normalizado com `strip().lower()`.
- [ ] **Step 4:** Rodar → PASS.

### Task 5: JWKS e health

**Files:** Create `app/api/jwks.py`, `app/api/health.py`; Test `tests/test_jwks.py`, `tests/test_health.py`.

- [ ] **Step 1:** `test_jwks_returns_one_rsa_key_with_cache_header` (`Cache-Control: public, max-age=300`), `test_token_from_login_verifies_with_published_jwks`, `test_health_ok_with_database`, `test_health_503_when_database_down` (sessão que falha).
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** `GET /.well-known/jwks.json` e `GET /health` (executa `SELECT 1`).
- [ ] **Step 4:** Rodar → PASS.

### Task 6: Seed

**Files:** Create `app/cli.py`; Test `tests/test_seed.py`.

**Interfaces:**
- Produces: `run_seed(environ: Mapping[str, str], session: Session, hasher: PasswordHasher) -> SeedResult` (`created: bool`); `python -m app.cli seed`.

- [ ] **Step 1:** `test_seed_blocked_without_enabled_flag`, `test_seed_blocked_in_production`, `test_seed_requires_email_and_password`, `test_seed_creates_admin_with_argon2_hash`, `test_seed_twice_creates_one_user`, `test_seed_does_not_overwrite_existing_password`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** `INSERT ... ON CONFLICT (lower(email)) DO NOTHING` via `sqlalchemy.dialects.postgresql.insert`.
- [ ] **Step 4:** Rodar → PASS.

### Task 7: Compatibilidade com o `content-service` e documentação

**Files:** Create `README.md` do serviço; Modify `spec/spec.md` (estado de Etapa 0 e questões Q1/Q2 resolvidas).

- [ ] **Step 1:** Subir o serviço real (`uvicorn app.main:app`), fazer login por HTTP e conferir o token com `openssl dgst -sha256 -verify` contra a chave pública derivada; se PHP estiver disponível, rodar o middleware `AuthenticateBackofficeJwt` do `content-service` com esse token e com um token sem `roles`.
- [ ] **Step 2:** Executar a suíte completa: `pytest -q` → todos passam.
- [ ] **Step 3:** Registrar no spec o que foi verificado e o que não foi.

---

## Self-Review

- Cobertura do spec: login, JWKS, health, claims, fail-fast, seed, 401 idêntico, hash fictício, 400/422, problem+json, compatibilidade — todos mapeados a uma task.
- Consistência de tipos: `IssuedToken`, `TokenService.issue`, `PasswordHasher.verify_dummy` e `authenticate` têm a mesma assinatura em todas as tasks.
- Q1 (limite de tentativas) fica fora desta entrega e continua aberta no spec; Q2 (TTL) usa 8h até o usuário decidir.
