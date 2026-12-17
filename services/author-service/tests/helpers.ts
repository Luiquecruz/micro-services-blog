import { exportSPKI, generateKeyPair } from 'jose';
import { Pool } from 'pg';

export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL?.trim();
  if (!url) {
    throw new Error('TEST_DATABASE_URL is required to run the test suite.');
  }
  return url;
}

export function createTestPool(): Pool {
  return new Pool({ connectionString: testDatabaseUrl() });
}

export async function resetAuthors(pool: Pool): Promise<void> {
  await pool.query('TRUNCATE authors');
}

export async function generateSigningKeys() {
  const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
  return { publicKey, privateKey, publicKeyPem: await exportSPKI(publicKey) };
}

export function baseEnv(publicKeyPem: string): Record<string, string> {
  return {
    APP_ENV: 'local',
    DATABASE_URL: testDatabaseUrl(),
    AUTH_JWT_ISSUER: 'auth-service',
    AUTH_JWT_AUDIENCE: 'backoffice',
    AUTH_JWT_PUBLIC_KEY: publicKeyPem,
  };
}

export const ISSUER = 'auth-service';
export const AUDIENCE = 'backoffice';

export interface TokenOptions {
  claims?: Record<string, unknown>;
  issuer?: string;
  audience?: string;
  expiresIn?: string | number;
}

export async function signToken(privateKey: CryptoKey, options: TokenOptions = {}): Promise<string> {
  const { SignJWT } = await import('jose');
  return new SignJWT({ roles: ['admin'], scope: 'backoffice', ...options.claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setIssuer(options.issuer ?? ISSUER)
    .setAudience(options.audience ?? AUDIENCE)
    .setSubject('6f1c2a3e-0000-4000-8000-000000000001')
    .setIssuedAt()
    .setExpirationTime(options.expiresIn ?? '1h')
    .sign(privateKey);
}

export async function buildTestApp(logStream?: { write(chunk: string): void }) {
  const { AuthorRepository } = await import('../src/repository/author-repository.ts');
  const { AuthorService } = await import('../src/service/author-service.ts');
  const { createTokenVerifier } = await import('../src/http/jwt.ts');
  const { buildApp } = await import('../src/http/app.ts');

  const keys = await generateSigningKeys();
  const pool = createTestPool();
  const service = new AuthorService(new AuthorRepository(pool));
  const verifyToken = await createTokenVerifier({
    issuer: ISSUER,
    audience: AUDIENCE,
    publicKeyPem: keys.publicKeyPem,
    jwksUrl: undefined,
  });
  const app = buildApp({
    service,
    verifyToken,
    logger: logStream ? { level: 'error', stream: logStream } : false,
  });
  const token = (options?: TokenOptions) => signToken(keys.privateKey, options);
  const authorization = async (options?: TokenOptions) => ({ authorization: `Bearer ${await token(options)}` });
  return { app, pool, keys, token, authorization, service };
}
