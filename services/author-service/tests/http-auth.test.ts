import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { createTokenVerifier } from '../src/http/jwt.ts';
import { AUDIENCE, ISSUER, buildTestApp, resetAuthors, signToken } from './helpers.ts';

let context: Awaited<ReturnType<typeof buildTestApp>>;
const LIST_URL = '/v1/admin/authors';

before(async () => {
  context = await buildTestApp();
  await resetAuthors(context.pool);
});
after(async () => {
  await context.app.close();
  await context.pool.end();
});

async function status(headers: Record<string, string>): Promise<{ code: number; type: string; challenge: unknown }> {
  const response = await context.app.inject({ method: 'GET', url: LIST_URL, headers });
  return { code: response.statusCode, type: String(response.headers['content-type']), challenge: response.headers['www-authenticate'] };
}

describe('admin authentication', () => {
  it('returns 401 problem+json with a Bearer challenge when no token is sent', async () => {
    const result = await status({});
    assert.equal(result.code, 401);
    assert.match(result.type, /^application\/problem\+json/);
    assert.equal(result.challenge, 'Bearer');
  });

  it('returns 401 for malformed, expired, wrong issuer, wrong audience and foreign-key tokens', async () => {
    const foreign = await generateKeyPair('RS256');
    const rejected = [
      'Bearer not-a-jwt',
      'Basic abc',
      `Bearer ${await context.token({ expiresIn: -60 })}`,
      `Bearer ${await context.token({ issuer: 'someone-else' })}`,
      `Bearer ${await context.token({ audience: 'public' })}`,
      `Bearer ${await signToken(foreign.privateKey)}`,
    ];
    for (const authorization of rejected) {
      assert.equal((await status({ authorization })).code, 401, authorization.slice(0, 40));
    }
  });

  it('returns 401 for a token signed with HS256 using the public key as secret', async () => {
    const forged = await new SignJWT({ roles: ['admin'] })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode(context.keys.publicKeyPem));
    assert.equal((await status({ authorization: `Bearer ${forged}` })).code, 401);
  });

  it('returns 403 when the token has neither an allowed role nor the backoffice scope', async () => {
    assert.equal((await status(await context.authorization({ claims: { roles: ['reader'], scope: 'read' } }))).code, 403);
    assert.equal((await status(await context.authorization({ claims: { roles: [], scope: '' } }))).code, 403);
  });

  it('accepts admin role, editor role or backoffice scope', async () => {
    assert.equal((await status(await context.authorization({ claims: { roles: ['admin'], scope: '' } }))).code, 200);
    assert.equal((await status(await context.authorization({ claims: { roles: ['editor'], scope: '' } }))).code, 200);
    assert.equal((await status(await context.authorization({ claims: { roles: [], scope: 'openid backoffice' } }))).code, 200);
  });

  it('keeps the public route open without a token', async () => {
    const response = await context.app.inject({ method: 'GET', url: '/v1/authors/anyone' });
    assert.equal(response.statusCode, 404);
  });
});

describe('token verifier with a remote JWKS', () => {
  it('verifies tokens against the published key set', async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
    const jwk = { ...(await exportJWK(publicKey)), kid: 'test-key', alg: 'RS256', use: 'sig' };
    const server = createServer((_request, response) => {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ keys: [jwk] }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const { port } = server.address() as AddressInfo;
      const verify = await createTokenVerifier({ issuer: ISSUER, audience: AUDIENCE, publicKeyPem: undefined, jwksUrl: `http://127.0.0.1:${port}/jwks.json` });
      const payload = await verify(await signToken(privateKey));
      assert.equal(payload.iss, ISSUER);
      await assert.rejects(verify(await signToken((await generateKeyPair('RS256')).privateKey)));
    } finally {
      server.close();
    }
  });
});
