import path from 'node:path';

export class ConfigError extends Error {}

export interface Config {
  appEnv: string;
  databaseUrl: string;
  httpPort: number;
  grpcAddress: string;
  grpcAuthToken: string | undefined;
  protoPath: string;
  jwt: {
    issuer: string;
    audience: string;
    publicKeyPem: string | undefined;
    jwksUrl: string | undefined;
  };
}

const PLACEHOLDER = 'CHANGE_ME';

// The gRPC channel carries no end-user identity, so outside developer machines
// it must be protected by a shared service token; local runs stay frictionless.
const ENVIRONMENTS_WITHOUT_GRPC_TOKEN = new Set(['local', 'development']);

function optional(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value = env[name]?.trim();
  return value && value !== PLACEHOLDER ? value : undefined;
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = optional(env, name);
  if (value === undefined) {
    throw new ConfigError(`Environment variable "${name}" is required and must not be empty or "${PLACEHOLDER}".`);
  }
  return value;
}

function readPort(env: NodeJS.ProcessEnv): number {
  const raw = env.PORT?.trim();
  if (!raw) {
    return 8020;
  }
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigError('PORT must be an integer between 1 and 65535.');
  }
  return port;
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const appEnv = required(env, 'APP_ENV');
  const publicKeyPem = optional(env, 'AUTH_JWT_PUBLIC_KEY')?.replaceAll('\\n', '\n');
  const jwksUrl = optional(env, 'AUTH_JWKS_URL');
  if ((publicKeyPem === undefined) === (jwksUrl === undefined)) {
    throw new ConfigError('Set exactly one of AUTH_JWT_PUBLIC_KEY and AUTH_JWKS_URL.');
  }

  const grpcAuthToken = optional(env, 'GRPC_AUTH_TOKEN');
  if (grpcAuthToken === undefined && !ENVIRONMENTS_WITHOUT_GRPC_TOKEN.has(appEnv)) {
    throw new ConfigError(`Environment variable "GRPC_AUTH_TOKEN" is required when APP_ENV is "${appEnv}".`);
  }

  return {
    appEnv,
    databaseUrl: required(env, 'DATABASE_URL'),
    httpPort: readPort(env),
    grpcAddress: optional(env, 'GRPC_ADDRESS') ?? '0.0.0.0:50051',
    grpcAuthToken,
    protoPath: optional(env, 'PROTO_PATH') ?? path.resolve(import.meta.dirname, '../../../proto/author/v1/author.proto'),
    jwt: {
      issuer: required(env, 'AUTH_JWT_ISSUER'),
      audience: required(env, 'AUTH_JWT_AUDIENCE'),
      publicKeyPem,
      jwksUrl,
    },
  };
}
