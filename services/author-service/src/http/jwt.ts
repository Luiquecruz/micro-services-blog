import { createRemoteJWKSet, importSPKI, jwtVerify } from 'jose';
import type { JWTPayload } from 'jose';
import type { Config } from '../config.ts';

export type TokenVerifier = (token: string) => Promise<JWTPayload>;

// Only these roles (or the backoffice scope) may manage authors. The rule mirrors
// content-service so a token valid for one backoffice API is valid for the other.
const BACKOFFICE_ROLES: readonly string[] = ['admin', 'editor'];
const BACKOFFICE_SCOPE = 'backoffice';

export async function createTokenVerifier(jwt: Config['jwt']): Promise<TokenVerifier> {
  const options = { algorithms: ['RS256'], issuer: jwt.issuer, audience: jwt.audience };

  if (jwt.publicKeyPem !== undefined) {
    const publicKey = await importSPKI(jwt.publicKeyPem, 'RS256');
    return async (token) => (await jwtVerify(token, publicKey, options)).payload;
  }

  const keySet = createRemoteJWKSet(new URL(jwt.jwksUrl!));
  return async (token) => (await jwtVerify(token, keySet, options)).payload;
}

export function hasBackofficeAccess(payload: JWTPayload): boolean {
  const roles = Array.isArray(payload.roles) ? payload.roles : [];
  if (roles.some((role) => typeof role === 'string' && BACKOFFICE_ROLES.includes(role))) {
    return true;
  }
  return typeof payload.scope === 'string' && payload.scope.split(/\s+/).includes(BACKOFFICE_SCOPE);
}
