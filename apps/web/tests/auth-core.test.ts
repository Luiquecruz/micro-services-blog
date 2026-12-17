import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import { before, describe, it } from "node:test";
import { SignJWT, exportJWK, exportSPKI, generateKeyPair } from "jose";
import {
  AuthConfigError,
  authenticateWithAuthService,
  loadAuthConfig,
  verifyAccessToken,
} from "../src/lib/auth-core.ts";

describe("auth-core", () => {
  let privateKey: CryptoKey;
  let publicKeyPem: string;
  let jwk: Record<string, unknown>;
  let kid: string;

  before(async () => {
    const pair = await generateKeyPair("RS256", { modulusLength: 2048 });
    privateKey = pair.privateKey;
    publicKeyPem = await exportSPKI(pair.publicKey);
    const exportedJwk = await exportJWK(pair.publicKey);
    const der = crypto
      .createPublicKey(publicKeyPem)
      .export({ type: "spki", format: "der" });
    kid = crypto.createHash("sha256").update(der).digest("base64url");
    jwk = {
      ...exportedJwk,
      use: "sig",
      alg: "RS256",
      kid,
    };
  });

  async function issueToken(overrides: Record<string, unknown> = {}) {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({
      roles: ["admin"],
      scope: "backoffice",
      jti: crypto.randomUUID(),
      ...overrides,
    })
      .setProtectedHeader({ alg: "RS256", typ: "JWT", kid })
      .setIssuer((overrides.iss as string) ?? "auth-service")
      .setAudience((overrides.aud as string) ?? "backoffice")
      .setSubject((overrides.sub as string) ?? "11111111-1111-4111-8111-111111111111")
      .setIssuedAt(now)
      .setExpirationTime((overrides.exp as number) ?? now + 3600)
      .sign(privateKey);
  }

  async function withAuthServer(
    handler: (
      req: http.IncomingMessage,
      res: http.ServerResponse,
    ) => Promise<void> | void,
    run: (baseUrl: string) => Promise<void>,
  ) {
    const server = http.createServer((req, res) => {
      void Promise.resolve(handler(req, res)).catch((err) => {
        res.statusCode = 500;
        res.end(String(err));
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      await run(baseUrl);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  }

  it("validates required configuration fail-fast and derives default JWKS URL", () => {
    assert.throws(
      () =>
        loadAuthConfig({
          AUTH_JWT_ISSUER: "auth-service",
          AUTH_JWT_AUDIENCE: "backoffice",
        }),
      AuthConfigError,
    );

    assert.throws(
      () =>
        loadAuthConfig({
          AUTH_SERVICE_URL: "http://127.0.0.1:8010",
          AUTH_JWT_ISSUER: "CHANGE_ME",
          AUTH_JWT_AUDIENCE: "backoffice",
        }),
      AuthConfigError,
    );

    assert.throws(
      () =>
        loadAuthConfig({
          AUTH_SERVICE_URL: "http://127.0.0.1:8010",
          AUTH_JWT_ISSUER: "auth-service",
          AUTH_JWT_AUDIENCE: "backoffice",
          AUTH_JWT_PUBLIC_KEY: publicKeyPem,
          AUTH_JWKS_URL: "http://127.0.0.1:8010/.well-known/jwks.json",
        }),
      AuthConfigError,
    );

    const cfg = loadAuthConfig({
      AUTH_SERVICE_URL: "http://127.0.0.1:8010/",
      AUTH_JWT_ISSUER: "auth-service",
      AUTH_JWT_AUDIENCE: "backoffice",
    });
    assert.equal(cfg.authServiceUrl, "http://127.0.0.1:8010");
    assert.equal(cfg.jwksUrl, "http://127.0.0.1:8010/.well-known/jwks.json");
    assert.equal(cfg.timeoutMs, 5000);
  });

  it("authenticates via /v1/auth/login and verifies RS256 token via JWKS", async () => {
    const validToken = await issueToken();

    await withAuthServer(
      async (req, res) => {
        if (req.url === "/.well-known/jwks.json" && req.method === "GET") {
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ keys: [jwk] }));
          return;
        }
        if (req.url === "/v1/auth/login" && req.method === "POST") {
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(Buffer.from(chunk));
          const payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          const normalizedEmail = String(payload.email ?? "").trim().toLowerCase();
          if (normalizedEmail === "editor@example.com" && payload.password === "valid-secret") {
            res.setHeader("Content-Type", "application/json");
            res.end(
              JSON.stringify({
                access_token: validToken,
                token_type: "Bearer",
                expires_in: 28800,
              }),
            );
            return;
          }
          res.statusCode = 401;
          res.setHeader("Content-Type", "application/problem+json");
          res.end(JSON.stringify({ status: 401, detail: "E-mail ou senha inválidos." }));
        }
      },
      async (baseUrl) => {
        const env = {
          AUTH_SERVICE_URL: baseUrl,
          AUTH_JWT_ISSUER: "auth-service",
          AUTH_JWT_AUDIENCE: "backoffice",
        };

        const success = await authenticateWithAuthService(
          " Editor@Example.com ",
          "valid-secret",
          env,
        );
        assert.equal(success.ok, true);
        if (success.ok) {
          assert.equal(success.email, "editor@example.com");
          assert.equal(success.expiresIn, 28800);
          assert.deepEqual(success.claims.roles, ["admin"]);
        }

        const failure = await authenticateWithAuthService(
          "editor@example.com",
          "wrong",
          env,
        );
        assert.equal(failure.ok, false);
        if (!failure.ok) {
          assert.equal(failure.status, 401);
          assert.equal(failure.detail, "E-mail ou senha inválidos.");
        }
      },
    );
  });

  it("verifies token via AUTH_JWT_PUBLIC_KEY and enforces issuer, audience, expiry and roles", async () => {
    const env = {
      AUTH_SERVICE_URL: "http://127.0.0.1:8010",
      AUTH_JWT_ISSUER: "auth-service",
      AUTH_JWT_AUDIENCE: "backoffice",
      AUTH_JWT_PUBLIC_KEY: publicKeyPem.replaceAll("\n", "\\n"),
    };

    const valid = await issueToken({ roles: ["editor"], scope: "" });
    const okResult = await verifyAccessToken(valid, env);
    assert.equal(okResult.ok, true);

    const scopeOnly = await issueToken({ roles: ["reader"], scope: "backoffice" });
    const scopeResult = await verifyAccessToken(scopeOnly, env);
    assert.equal(scopeResult.ok, true);

    const forbidden = await issueToken({ roles: ["viewer"], scope: "public" });
    const forbiddenResult = await verifyAccessToken(forbidden, env);
    assert.deepEqual(forbiddenResult, { ok: false, reason: "forbidden" });

    const expired = await issueToken({ exp: Math.floor(Date.now() / 1000) - 60 });
    const expiredResult = await verifyAccessToken(expired, env);
    assert.deepEqual(expiredResult, { ok: false, reason: "invalid" });

    const wrongIssuer = await issueToken({ iss: "other-issuer" });
    assert.deepEqual(await verifyAccessToken(wrongIssuer, env), {
      ok: false,
      reason: "invalid",
    });
  });

  it("returns 403 when auth-service issues a token without backoffice permission", async () => {
    const forbiddenToken = await issueToken({ roles: ["viewer"], scope: "read" });

    await withAuthServer(
      (req, res) => {
        if (req.url === "/.well-known/jwks.json") {
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ keys: [jwk] }));
          return;
        }
        res.setHeader("Content-Type", "application/json");
        res.end(
          JSON.stringify({
            access_token: forbiddenToken,
            token_type: "Bearer",
            expires_in: 3600,
          }),
        );
      },
      async (baseUrl) => {
        const result = await authenticateWithAuthService("viewer@example.com", "pw", {
          AUTH_SERVICE_URL: baseUrl,
          AUTH_JWT_ISSUER: "auth-service",
          AUTH_JWT_AUDIENCE: "backoffice",
        });
        assert.equal(result.ok, false);
        if (!result.ok) {
          assert.equal(result.status, 403);
        }
      },
    );
  });

  it("returns 503 when auth-service is unreachable or returns 5xx", async () => {
    await withAuthServer(
      (_req, res) => {
        res.statusCode = 500;
        res.end("Internal Error");
      },
      async (baseUrl) => {
        const serverError = await authenticateWithAuthService("a@b.com", "pw", {
          AUTH_SERVICE_URL: baseUrl,
          AUTH_JWT_ISSUER: "auth-service",
          AUTH_JWT_AUDIENCE: "backoffice",
        });
        assert.equal(serverError.ok, false);
        if (!serverError.ok) {
          assert.equal(serverError.status, 503);
        }
      },
    );

    const unreachable = await authenticateWithAuthService("a@b.com", "pw", {
      AUTH_SERVICE_URL: "http://127.0.0.1:1",
      AUTH_JWT_ISSUER: "auth-service",
      AUTH_JWT_AUDIENCE: "backoffice",
      AUTH_SERVICE_TIMEOUT_MS: "500",
    });
    assert.equal(unreachable.ok, false);
    if (!unreachable.ok) {
      assert.equal(unreachable.status, 503);
    }
  });
});
