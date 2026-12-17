import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { after, before, beforeEach, describe, it } from 'node:test';
import { buildTestApp, resetAuthors } from '#tests/helpers.ts';

let context: Awaited<ReturnType<typeof buildTestApp>>;
let headers: Record<string, string>;
const BASE = '/v1/admin/authors';
const MISSING_ID = '11111111-1111-4111-8111-111111111199';
const logs: string[] = [];

before(async () => {
  context = await buildTestApp({ write: (chunk) => void logs.push(chunk) });
  headers = await context.authorization();
});
beforeEach(() => resetAuthors(context.pool));
after(async () => {
  await context.app.close();
  await context.pool.end();
});

async function call(method: 'GET' | 'POST' | 'PATCH', url: string, payload?: unknown) {
  const response = await context.app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as object }) });
  const text = response.body;
  return { status: response.statusCode, type: String(response.headers['content-type']), body: text ? JSON.parse(text) : null };
}

async function createAuthor(name = 'Ana Silva', slug = 'ana-silva') {
  const response = await call('POST', BASE, { name, slug });
  assert.equal(response.status, 201);
  return response.body;
}

describe('POST /v1/admin/authors', () => {
  it('creates an active author and returns 201 with the admin shape', async () => {
    const response = await call('POST', BASE, { name: ' Ana Silva ', slug: 'Ana-Silva', bio: 'Bio', avatar_url: 'https://x.example/a.png' });
    assert.equal(response.status, 201);
    assert.equal(response.body.status, 'active');
    assert.equal(response.body.slug, 'ana-silva');
    assert.equal(response.body.name, 'Ana Silva');
    assert.match(response.body.id, /^[0-9a-f-]{36}$/);
    assert.match(response.body.created_at, /Z$/);
  });

  it('returns 422 with per-field errors for invalid input, status and unknown keys', async () => {
    const response = await call('POST', BASE, { name: 'A', slug: 'Bad Slug', status: 'inactive' });
    assert.equal(response.status, 422);
    assert.match(response.type, /^application\/problem\+json/);
    assert.deepEqual(Object.keys(response.body.errors).sort(), ['name', 'slug', 'status']);
    assert.equal(response.body.status, 422);
  });

  it('returns 409 when the slug exists, regardless of letter case', async () => {
    await createAuthor();
    const response = await call('POST', BASE, { name: 'Other', slug: 'ANA-SILVA' });
    assert.equal(response.status, 409);
    assert.ok(response.body.errors.slug);
  });

  it('lets exactly one of two concurrent creates with the same slug win', async () => {
    const results = await Promise.all([call('POST', BASE, { name: 'First', slug: 'Same-Slug' }), call('POST', BASE, { name: 'Second', slug: 'same-slug' })]);
    assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
  });

  it('returns 400 for malformed JSON', async () => {
    const response = await context.app.inject({ method: 'POST', url: BASE, headers: { ...headers, 'content-type': 'application/json' }, payload: '{oops' });
    assert.equal(response.statusCode, 400);
    assert.match(String(response.headers['content-type']), /^application\/problem\+json/);
  });
});

describe('GET /v1/admin/authors/:id', () => {
  it('returns the author, including inactive ones', async () => {
    const created = await createAuthor();
    await call('POST', `${BASE}/${created.id}/deactivate`);
    const response = await call('GET', `${BASE}/${created.id}`);
    assert.equal(response.status, 200);
    assert.equal(response.body.status, 'inactive');
  });

  it('returns 404 for an unknown id and 400 for a malformed one', async () => {
    assert.equal((await call('GET', `${BASE}/${MISSING_ID}`)).status, 404);
    assert.equal((await call('GET', `${BASE}/not-a-uuid`)).status, 400);
  });
});

describe('PATCH /v1/admin/authors/:id', () => {
  it('updates provided fields and clears bio and avatar_url with null', async () => {
    const created = await call('POST', BASE, { name: 'Ana', slug: 'ana', bio: 'Bio', avatar_url: 'https://x.example/a.png' });
    const response = await call('PATCH', `${BASE}/${created.body.id}`, { name: 'Ana Maria', bio: null, avatar_url: null });
    assert.equal(response.status, 200);
    assert.deepEqual([response.body.name, response.body.bio, response.body.avatar_url, response.body.slug], ['Ana Maria', null, null, 'ana']);
  });

  it('does not touch updated_at for an empty patch', async () => {
    const created = await createAuthor();
    await sleep(5);
    const response = await call('PATCH', `${BASE}/${created.id}`, {});
    assert.equal(response.status, 200);
    assert.equal(response.body.updated_at, created.updated_at);
  });

  it('returns 422 for id, status, unknown keys and null name', async () => {
    const created = await createAuthor();
    for (const payload of [{ id: MISSING_ID }, { status: 'inactive' }, { anything: 1 }, { name: null }]) {
      assert.equal((await call('PATCH', `${BASE}/${created.id}`, payload)).status, 422, JSON.stringify(payload));
    }
  });

  it('returns 409 on a taken slug and 404 for a missing author', async () => {
    await createAuthor('Ana', 'ana');
    const bruno = await createAuthor('Bruno', 'bruno');
    assert.equal((await call('PATCH', `${BASE}/${bruno.id}`, { slug: 'ana' })).status, 409);
    assert.equal((await call('PATCH', `${BASE}/${MISSING_ID}`, { name: 'Nobody' })).status, 404);
  });
});

describe('activate and deactivate', () => {
  it('are idempotent and keep updated_at on repeats', async () => {
    const created = await createAuthor();
    const first = await call('POST', `${BASE}/${created.id}/deactivate`);
    await sleep(5);
    const second = await call('POST', `${BASE}/${created.id}/deactivate`);
    assert.deepEqual([first.status, second.status, second.body.status], [200, 200, 'inactive']);
    assert.equal(second.body.updated_at, first.body.updated_at);
    const reactivated = await call('POST', `${BASE}/${created.id}/activate`);
    const again = await call('POST', `${BASE}/${created.id}/activate`);
    assert.deepEqual([reactivated.body.status, again.status], ['active', 200]);
  });

  it('return 404 for a missing author', async () => {
    assert.equal((await call('POST', `${BASE}/${MISSING_ID}/activate`)).status, 404);
  });
});

describe('GET /v1/admin/authors', () => {
  it('returns the paginated envelope ordered by name', async () => {
    await createAuthor('Carla', 'carla');
    await createAuthor('Ana', 'ana');
    await createAuthor('Bruno', 'bruno');
    const response = await call('GET', `${BASE}?page=1&page_size=2`);
    assert.equal(response.status, 200);
    assert.deepEqual(response.body.items.map((author: { name: string }) => author.name), ['Ana', 'Bruno']);
    assert.deepEqual([response.body.page, response.body.page_size, response.body.total], [1, 2, 3]);
  });

  it('filters by status and by query', async () => {
    const ana = await createAuthor('Ana', 'ana');
    await createAuthor('Bruno', 'bruno');
    await call('POST', `${BASE}/${ana.id}/deactivate`);
    assert.equal((await call('GET', `${BASE}?status=inactive`)).body.total, 1);
    assert.equal((await call('GET', `${BASE}?query=BRU`)).body.items[0].slug, 'bruno');
  });

  it('uses defaults of page 1 and page_size 20', async () => {
    const response = await call('GET', BASE);
    assert.deepEqual([response.body.page, response.body.page_size], [1, 20]);
  });

  it('returns 400 for invalid paging and status parameters', async () => {
    for (const query of ['page_size=0', 'page_size=101', 'page=0', 'page=abc', 'page_size=1.5', 'status=banned', 'status=active&status=inactive']) {
      assert.equal((await call('GET', `${BASE}?${query}`)).status, 400, query);
    }
  });
});

describe('error handling', () => {
  it('returns problem+json 404 for unknown routes', async () => {
    const response = await call('GET', '/v1/admin/nothing');
    assert.equal(response.status, 404);
    assert.match(response.type, /^application\/problem\+json/);
  });

  it('hides internal error details from the client and logs them', async () => {
    logs.length = 0;
    const original = context.service.list.bind(context.service);
    context.service.list = async () => {
      throw new Error('secret database detail');
    };
    try {
      const response = await call('GET', BASE);
      assert.equal(response.status, 500);
      assert.ok(!JSON.stringify(response.body).includes('secret database detail'));
      assert.ok(logs.join('').includes('secret database detail'));
    } finally {
      context.service.list = original;
    }
  });
});
