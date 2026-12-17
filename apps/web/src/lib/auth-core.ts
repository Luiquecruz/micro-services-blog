import {
  createRemoteJWKSet,
  importSPKI,
  jwtVerify,
  type JWTPayload,
} from "jose";

const PLACEHOLDER = "CHANGE_ME";
const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_EXPIRES_IN_SECONDS = 60 * 60 * 8;
const BACKOFFICE_ROLES = new Set(["admin", "editor"]);
const BACKOFFICE_SCOPE = "backoffice";

export class AuthConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthConfigError";
  }
}

export interface AuthConfig {
  authServiceUrl: string;
  jwtIssuer: string;
  jwtAudience: string;
  jwksUrl?: string;
  publicKeyPem?: string;
  timeoutMs: number;
}

export interface VerifiedTokenClaims {
  sub: string;
  roles: string[];
  scope: string;
  exp: number;
}

export type TokenVerificationResult =
  | { ok: true; claims: VerifiedTokenClaims }
  | { ok: false; reason: "invalid" | "forbidden" };

export type AuthServiceLoginResult =
  | {
      ok: true;
      accessToken: string;
      expiresIn: number;
      claims: VerifiedTokenClaims;
      email: string;
    }
  | {
      ok: false;
      status: number;
      detail: string;
      errors?: Record<string, string[]>;
    };

type KeyLikeOrJwks =
  | ReturnType<typeof createRemoteJWKSet>
  | Awaited<ReturnType<typeof importSPKI>>;

const verifierCache = new Map<string, Promise<KeyLikeOrJwks>>();

function readOptional(
  env: Record<string, string | undefined>,
  name: string,
): string | undefined {
  const value = env[name]?.trim();
  if (!value || value === PLACEHOLDER) {
    return undefined;
  }
  return value;
}

function readRequired(
  env: Record<string, string | undefined>,
  name: string,
): string {
  const value = readOptional(env, name);
  if (!value) {
    throw new AuthConfigError(
      `Variável de ambiente obrigatória "${name}" deve estar definida e não pode ser "${PLACEHOLDER}".`,
    );
  }
  return value;
}

function parseHttpUrl(raw: string, envName: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new AuthConfigError(
      `Variável de ambiente "${envName}" precisa ser uma URL http(s) válida.`,
    );
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new AuthConfigError(
      `Variável de ambiente "${envName}" deve usar protocolo http:// ou https://.`,
    );
  }
  return parsed;
}

function readTimeoutMs(env: Record<string, string | undefined>): number {
  const raw = env.AUTH_SERVICE_TIMEOUT_MS?.trim();
  if (!raw) {
    return DEFAULT_TIMEOUT_MS;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new AuthConfigError(
      'Variável de ambiente "AUTH_SERVICE_TIMEOUT_MS" deve ser um inteiro positivo.',
    );
  }
  return parsed;
}

export function loadAuthConfig(
  env: Record<string, string | undefined> = process.env,
): AuthConfig {
  const rawServiceUrl = readRequired(env, "AUTH_SERVICE_URL");
  const parsedServiceUrl = parseHttpUrl(rawServiceUrl, "AUTH_SERVICE_URL");
  const authServiceUrl = parsedServiceUrl.toString().replace(/\/+$/, "");

  const jwtIssuer = readRequired(env, "AUTH_JWT_ISSUER");
  const jwtAudience = readRequired(env, "AUTH_JWT_AUDIENCE");

  const rawPublicKey = readOptional(env, "AUTH_JWT_PUBLIC_KEY");
  const publicKeyPem = rawPublicKey?.replaceAll("\\n", "\n");
  const rawJwksUrl = readOptional(env, "AUTH_JWKS_URL");

  if (publicKeyPem !== undefined && rawJwksUrl !== undefined) {
    throw new AuthConfigError(
      "Defina apenas uma entre AUTH_JWT_PUBLIC_KEY e AUTH_JWKS_URL.",
    );
  }

  let jwksUrl: string | undefined;
  if (rawJwksUrl !== undefined) {
    jwksUrl = parseHttpUrl(rawJwksUrl, "AUTH_JWKS_URL").toString();
  } else if (publicKeyPem === undefined) {
    jwksUrl = `${authServiceUrl}/.well-known/jwks.json`;
  }

  return {
    authServiceUrl,
    jwtIssuer,
    jwtAudience,
    jwksUrl,
    publicKeyPem,
    timeoutMs: readTimeoutMs(env),
  };
}

export function hasBackofficeAccess(payload: JWTPayload): boolean {
  const roles = Array.isArray(payload.roles) ? payload.roles : [];
  if (
    roles.some(
      (role) => typeof role === "string" && BACKOFFICE_ROLES.has(role),
    )
  ) {
    return true;
  }

  if (typeof payload.scope === "string") {
    const scopes = payload.scope.trim().split(/\s+/);
    if (scopes.includes(BACKOFFICE_SCOPE)) {
      return true;
    }
  }

  return false;
}

async function getKeyOrJwks(config: AuthConfig): Promise<KeyLikeOrJwks> {
  if (config.publicKeyPem !== undefined) {
    const cacheKey = `spki:${config.publicKeyPem}`;
    let pending = verifierCache.get(cacheKey);
    if (!pending) {
      pending = importSPKI(config.publicKeyPem, "RS256").catch((error) => {
        verifierCache.delete(cacheKey);
        throw error;
      });
      verifierCache.set(cacheKey, pending);
    }
    return pending;
  }

  const cacheKey = `jwks:${config.jwksUrl!}`;
  let pending = verifierCache.get(cacheKey);
  if (!pending) {
    pending = Promise.resolve(createRemoteJWKSet(new URL(config.jwksUrl!)));
    verifierCache.set(cacheKey, pending);
  }
  return pending;
}

export async function verifyAccessToken(
  token: string,
  env: Record<string, string | undefined> = process.env,
): Promise<TokenVerificationResult> {
  const trimmed = token.trim();
  if (!trimmed) {
    return { ok: false, reason: "invalid" };
  }

  const config = loadAuthConfig(env);

  let payload: JWTPayload;
  try {
    const verifier = await getKeyOrJwks(config);
    const verified = await jwtVerify(trimmed, verifier as Parameters<typeof jwtVerify>[1], {
      algorithms: ["RS256"],
      issuer: config.jwtIssuer,
      audience: config.jwtAudience,
    });
    payload = verified.payload;
  } catch {
    return { ok: false, reason: "invalid" };
  }

  if (
    typeof payload.sub !== "string" ||
    payload.sub.trim().length === 0 ||
    typeof payload.exp !== "number"
  ) {
    return { ok: false, reason: "invalid" };
  }

  if (!hasBackofficeAccess(payload)) {
    return { ok: false, reason: "forbidden" };
  }

  const roles = Array.isArray(payload.roles)
    ? payload.roles.filter((r): r is string => typeof r === "string")
    : [];
  const scope = typeof payload.scope === "string" ? payload.scope : "";

  return {
    ok: true,
    claims: {
      sub: payload.sub,
      roles,
      scope,
      exp: payload.exp,
    },
  };
}

export async function authenticateWithAuthService(
  email: string,
  password: string,
  env: Record<string, string | undefined> = process.env,
): Promise<AuthServiceLoginResult> {
  const config = loadAuthConfig(env);

  let response: Response;
  try {
    response = await fetch(`${config.authServiceUrl}/v1/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(config.timeoutMs),
      cache: "no-store",
    });
  } catch {
    return {
      ok: false,
      status: 503,
      detail: "Serviço de autenticação indisponível no momento. Tente novamente.",
    };
  }

  if (response.status >= 500) {
    return {
      ok: false,
      status: 503,
      detail: "Serviço de autenticação indisponível no momento. Tente novamente.",
    };
  }

  const body = (await response.json().catch(() => null)) as {
    access_token?: unknown;
    expires_in?: unknown;
    detail?: unknown;
    errors?: unknown;
  } | null;

  if (!response.ok) {
    const detail =
      typeof body?.detail === "string" && body.detail.trim().length > 0
        ? body.detail
        : response.status === 401
          ? "E-mail ou senha inválidos."
          : "Não foi possível autenticar. Verifique os dados informados.";

    const errors =
      body?.errors && typeof body.errors === "object" && !Array.isArray(body.errors)
        ? (body.errors as Record<string, string[]>)
        : undefined;

    return {
      ok: false,
      status: response.status,
      detail,
      errors,
    };
  }

  if (
    typeof body?.access_token !== "string" ||
    body.access_token.trim().length === 0
  ) {
    return {
      ok: false,
      status: 502,
      detail: "Resposta inválida do serviço de autenticação.",
    };
  }

  const verification = await verifyAccessToken(body.access_token, env);
  if (!verification.ok) {
    if (verification.reason === "forbidden") {
      return {
        ok: false,
        status: 403,
        detail: "Usuário sem permissão para acessar o backoffice.",
      };
    }
    return {
      ok: false,
      status: 502,
      detail: "Token emitido pelo serviço de autenticação não pôde ser validado.",
    };
  }

  const expiresIn =
    typeof body.expires_in === "number" &&
    Number.isFinite(body.expires_in) &&
    body.expires_in > 0
      ? Math.floor(body.expires_in)
      : DEFAULT_EXPIRES_IN_SECONDS;

  return {
    ok: true,
    accessToken: body.access_token,
    expiresIn,
    claims: verification.claims,
    email: email.trim().toLowerCase(),
  };
}
