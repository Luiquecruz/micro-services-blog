import crypto from "node:crypto";
import http from "node:http";
import { exportJWK, exportSPKI, generateKeyPair, SignJWT } from "jose";

function getRequiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Variável obrigatória "${name}" ausente para fake-auth-server.`);
  }
  return value;
}

function safeEqualText(a, b) {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

const port = Number(process.env.AUTH_SERVER_PORT || 8011);
const issuer = process.env.AUTH_JWT_ISSUER || "auth-service";
const audience = process.env.AUTH_JWT_AUDIENCE || "backoffice";
const expectedEmail = getRequiredEnv("TEST_ADMIN_EMAIL").toLowerCase();
const expectedPassword = getRequiredEnv("TEST_ADMIN_PASSWORD");
const adminSub = "00000000-0000-4000-8000-000000000001";

const { privateKey, publicKey } = await generateKeyPair("RS256", {
  modulusLength: 2048,
});
const exportedJwk = await exportJWK(publicKey);
const spkiPem = await exportSPKI(publicKey);
const spkiDer = crypto
  .createPublicKey(spkiPem)
  .export({ type: "spki", format: "der" });
const kid = crypto.createHash("sha256").update(spkiDer).digest("base64url");
const jwk = {
  ...exportedJwk,
  use: "sig",
  alg: "RS256",
  kid,
};

function jsonResponse(res, status, body, contentType = "application/json") {
  res.statusCode = status;
  res.setHeader("Content-Type", contentType);
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  if (req.url === "/health" && req.method === "GET") {
    jsonResponse(res, 200, { status: "ok" });
    return;
  }

  if (req.url === "/.well-known/jwks.json" && req.method === "GET") {
    res.setHeader("Cache-Control", "public, max-age=300");
    jsonResponse(res, 200, { keys: [jwk] });
    return;
  }

  if (req.url === "/v1/auth/login" && req.method === "POST") {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(Buffer.from(chunk));
    }

    let parsed;
    try {
      parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      jsonResponse(
        res,
        400,
        {
          type: "https://httpstatuses.com/400",
          title: "Requisição inválida",
          status: 400,
          detail: "O corpo da requisição precisa ser um JSON válido.",
        },
        "application/problem+json",
      );
      return;
    }

    const email = typeof parsed?.email === "string" ? parsed.email.trim().toLowerCase() : "";
    const password = typeof parsed?.password === "string" ? parsed.password : "";

    if (!email || !password) {
      jsonResponse(
        res,
        422,
        {
          type: "https://httpstatuses.com/422",
          title: "Erro de validação",
          status: 422,
          detail: "Os dados enviados são inválidos.",
        },
        "application/problem+json",
      );
      return;
    }

    if (!safeEqualText(email, expectedEmail) || !safeEqualText(password, expectedPassword)) {
      jsonResponse(
        res,
        401,
        {
          type: "https://httpstatuses.com/401",
          title: "Não autenticado",
          status: 401,
          detail: "E-mail ou senha inválidos.",
        },
        "application/problem+json",
      );
      return;
    }

    const now = Math.floor(Date.now() / 1000);
    const ttl = 28800;
    const accessToken = await new SignJWT({
      roles: ["admin"],
      scope: "backoffice",
      jti: crypto.randomUUID(),
    })
      .setProtectedHeader({ alg: "RS256", typ: "JWT", kid })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(adminSub)
      .setIssuedAt(now)
      .setExpirationTime(now + ttl)
      .sign(privateKey);

    jsonResponse(res, 200, {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: ttl,
    });
    return;
  }

  jsonResponse(
    res,
    404,
    {
      type: "https://httpstatuses.com/404",
      title: "Recurso não encontrado",
      status: 404,
      detail: "O recurso solicitado não existe.",
    },
    "application/problem+json",
  );
});

server.listen(port, "127.0.0.1", () => {
  console.log(`fake-auth-server listening on http://127.0.0.1:${port}`);
});
