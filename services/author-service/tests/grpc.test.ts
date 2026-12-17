import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import { startGrpcServer } from '../src/grpc/server.ts';
import { AuthorRepository } from '../src/repository/author-repository.ts';
import { createTestPool, resetAuthors } from './helpers.ts';

const PROTO_PATH = path.resolve(import.meta.dirname, '../../../proto/author/v1/author.proto');
const TOKEN = 'service-token-for-tests';
const pool = createTestPool();
const repository = new AuthorRepository(pool);

type Reply = { error?: grpc.ServiceError; response?: any };
let server: grpc.Server;
let client: any;
let port: number;

function createClient(address: string) {
  const definition = protoLoader.loadSync(PROTO_PATH, { keepCase: true, longs: String, enums: String, defaults: true, oneofs: true });
  const proto = grpc.loadPackageDefinition(definition) as any;
  return new proto.author.v1.AuthorService(address, grpc.credentials.createInsecure());
}

function call(method: string, request: object, token: string | null = TOKEN): Promise<Reply> {
  const metadata = new grpc.Metadata();
  if (token !== null) {
    metadata.set('authorization', `Bearer ${token}`);
  }
  return new Promise((resolve) => {
    client[method](request, metadata, (error: grpc.ServiceError | null, response: any) => {
      resolve(error ? { error } : { response });
    });
  });
}

before(async () => {
  ({ server, port } = await startGrpcServer({ repository, protoPath: PROTO_PATH, authToken: TOKEN, onError: () => {} }, '127.0.0.1:0'));
  client = createClient(`127.0.0.1:${port}`);
});
beforeEach(() => resetAuthors(pool));
after(async () => {
  client.close();
  server.forceShutdown();
  await pool.end();
});

async function seed(name: string, slug: string, status: 'active' | 'inactive' = 'active', bio: string | null = null) {
  const author = await repository.create({ name, slug, bio, avatarUrl: null });
  return status === 'inactive' ? (await repository.setStatus(author.id, 'inactive'))! : author;
}

describe('GetAuthorForPublication', () => {
  it('is eligible for active authors and not for inactive ones', async () => {
    const active = await seed('Ana', 'ana');
    const inactive = await seed('Diego', 'diego', 'inactive');
    const activeReply = await call('GetAuthorForPublication', { author_id: active.id });
    assert.deepEqual(activeReply.response, { author_id: active.id, name: 'Ana', slug: 'ana', eligible_for_publication: true });
    assert.equal((await call('GetAuthorForPublication', { author_id: inactive.id })).response.eligible_for_publication, false);
  });

  it('returns NOT_FOUND for an unknown author and INVALID_ARGUMENT for empty or malformed ids', async () => {
    assert.equal((await call('GetAuthorForPublication', { author_id: '11111111-1111-4111-8111-111111111199' })).error?.code, grpc.status.NOT_FOUND);
    assert.equal((await call('GetAuthorForPublication', { author_id: '' })).error?.code, grpc.status.INVALID_ARGUMENT);
    assert.equal((await call('GetAuthorForPublication', { author_id: 'nope' })).error?.code, grpc.status.INVALID_ARGUMENT);
  });
});

describe('GetPublicAuthor', () => {
  it('returns inactive authors with is_active=false and empty strings for null fields', async () => {
    const inactive = await seed('Diego', 'diego', 'inactive');
    const { response } = await call('GetPublicAuthor', { author_id: inactive.id });
    assert.deepEqual(response.author, { author_id: inactive.id, name: 'Diego', slug: 'diego', bio: '', avatar_url: '', is_active: false });
  });

  it('returns NOT_FOUND and INVALID_ARGUMENT like the other unary call', async () => {
    assert.equal((await call('GetPublicAuthor', { author_id: '11111111-1111-4111-8111-111111111199' })).error?.code, grpc.status.NOT_FOUND);
    assert.equal((await call('GetPublicAuthor', { author_id: '' })).error?.code, grpc.status.INVALID_ARGUMENT);
  });
});

describe('BatchGetPublicAuthors', () => {
  it('returns existing authors only, including inactive ones, without duplicating repeated ids', async () => {
    const ana = await seed('Ana', 'ana', 'active', 'Bio');
    const diego = await seed('Diego', 'diego', 'inactive');
    const missing = '11111111-1111-4111-8111-111111111199';
    const { response } = await call('BatchGetPublicAuthors', { author_ids: [ana.id, ana.id, missing, diego.id] });
    assert.deepEqual(Object.keys(response.authors).sort(), [ana.id, diego.id].sort());
    assert.equal(response.authors[ana.id].bio, 'Bio');
    assert.equal(response.authors[diego.id].is_active, false);
  });

  it('rejects an empty batch, more than 100 ids and malformed ids', async () => {
    assert.equal((await call('BatchGetPublicAuthors', { author_ids: [] })).error?.code, grpc.status.INVALID_ARGUMENT);
    const tooMany = Array.from({ length: 101 }, (_, index) => `11111111-1111-4111-8111-${String(index).padStart(12, '0')}`);
    assert.equal((await call('BatchGetPublicAuthors', { author_ids: tooMany })).error?.code, grpc.status.INVALID_ARGUMENT);
    assert.equal((await call('BatchGetPublicAuthors', { author_ids: tooMany.slice(0, 100) })).response !== undefined, true);
    assert.equal((await call('BatchGetPublicAuthors', { author_ids: ['nope'] })).error?.code, grpc.status.INVALID_ARGUMENT);
  });
});

describe('service authentication', () => {
  it('returns UNAUTHENTICATED without metadata or with a wrong token', async () => {
    const author = await seed('Ana', 'ana');
    assert.equal((await call('GetPublicAuthor', { author_id: author.id }, null)).error?.code, grpc.status.UNAUTHENTICATED);
    assert.equal((await call('GetPublicAuthor', { author_id: author.id }, 'wrong')).error?.code, grpc.status.UNAUTHENTICATED);
  });

  it('accepts every call without a token when none is configured', async () => {
    const open = await startGrpcServer({ repository, protoPath: PROTO_PATH, onError: () => {} }, '127.0.0.1:0');
    const openClient = createClient(`127.0.0.1:${open.port}`);
    try {
      const author = await seed('Ana', 'ana');
      const reply = await new Promise<Reply>((resolve) => {
        openClient.GetPublicAuthor({ author_id: author.id }, (error: grpc.ServiceError | null, response: any) => resolve(error ? { error } : { response }));
      });
      assert.equal(reply.response?.author.slug, 'ana');
    } finally {
      openClient.close();
      open.server.forceShutdown();
    }
  });
});
