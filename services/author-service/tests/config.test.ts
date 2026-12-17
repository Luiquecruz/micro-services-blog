import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { ConfigError, loadConfig } from '../src/config.ts';
import { baseEnv, generateSigningKeys } from './helpers.ts';

let env: Record<string, string>;

before(async () => {
  const { publicKeyPem } = await generateSigningKeys();
  env = baseEnv(publicKeyPem);
});

describe('loadConfig', () => {
  for (const name of ['DATABASE_URL', 'APP_ENV', 'AUTH_JWT_ISSUER', 'AUTH_JWT_AUDIENCE']) {
    it(`rejects missing, blank and placeholder ${name}`, () => {
      for (const value of [undefined, '   ', 'CHANGE_ME']) {
        const candidate: Record<string, string | undefined> = { ...env, [name]: value };
        assert.throws(() => loadConfig(candidate), (error: unknown) => {
          return error instanceof ConfigError && error.message.includes(name);
        });
      }
    });
  }

  it('requires exactly one of AUTH_JWT_PUBLIC_KEY and AUTH_JWKS_URL', () => {
    const { AUTH_JWT_PUBLIC_KEY: _removed, ...withoutKey } = env;
    assert.throws(() => loadConfig(withoutKey), ConfigError);
    assert.throws(() => loadConfig({ ...env, AUTH_JWKS_URL: 'http://auth-service:8010/.well-known/jwks.json' }), ConfigError);
    assert.equal(loadConfig({ ...withoutKey, AUTH_JWKS_URL: 'http://auth-service:8010/.well-known/jwks.json' }).jwt.jwksUrl, 'http://auth-service:8010/.well-known/jwks.json');
  });

  it('accepts a PEM written with literal backslash-n sequences', () => {
    const escaped = { ...env, AUTH_JWT_PUBLIC_KEY: env.AUTH_JWT_PUBLIC_KEY!.trim().replaceAll('\n', '\\n') };
    assert.match(loadConfig(escaped).jwt.publicKeyPem ?? '', /BEGIN PUBLIC KEY/);
  });

  it('requires GRPC_AUTH_TOKEN outside local and development', () => {
    assert.throws(() => loadConfig({ ...env, APP_ENV: 'production' }), (error: unknown) => {
      return error instanceof ConfigError && error.message.includes('GRPC_AUTH_TOKEN');
    });
    assert.equal(loadConfig({ ...env, APP_ENV: 'production', GRPC_AUTH_TOKEN: 'token-value' }).grpcAuthToken, 'token-value');
  });

  it('applies default ports and rejects invalid ones', () => {
    const config = loadConfig(env);
    assert.equal(config.httpPort, 8020);
    assert.equal(config.grpcAddress, '0.0.0.0:50051');
    assert.throws(() => loadConfig({ ...env, PORT: 'abc' }), ConfigError);
    assert.throws(() => loadConfig({ ...env, PORT: '70000' }), ConfigError);
  });
});
